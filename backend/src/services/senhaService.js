import bcrypt from 'bcrypt';
import pool from '../config/db.js';

// Quanto maior, mais lento fica pra alguém tentar adivinhar a senha
const CUSTO_DO_HASH = 10;

// Transforma a senha num hash. Do hash não dá pra voltar pra senha original
export async function criptografarSenha(senha) {
    return await bcrypt.hash(String(senha), CUSTO_DO_HASH);
}

// Diz se o que está salvo no banco já é um hash do bcrypt.
// Ex.: "$2b$10$..." com 60 letras -> true, "minhasenha" -> false
export function estaCriptografada(senhaSalva) {
    return senhaSalva.startsWith('$2') && senhaSalva.length === 60;
}

// Troca a senha antiga (texto puro) pelo hash.
// O "AND senhausuario" evita apagar uma senha que a pessoa acabou de mudar
async function salvarSenhaCriptografada(idUsuario, senhaAntiga) {
    const hash = await criptografarSenha(senhaAntiga);
    await pool.query(
        'UPDATE usuario SET senhausuario = $1 WHERE idusuario = $2 AND senhausuario = $3',
        [hash, idUsuario, senhaAntiga]
    );
}

// Confere a senha digitada no login.
// Conta antiga, ainda em texto puro, entra normal e já sai com a senha criptografada
export async function conferirSenha(usuario, senhaDigitada) {
    const senhaSalva = usuario.senhausuario;

    if (!senhaSalva) {
        return false;
    }
    if (estaCriptografada(senhaSalva)) {
        return await bcrypt.compare(String(senhaDigitada), senhaSalva);
    }
    if (senhaSalva !== String(senhaDigitada)) {
        return false;
    }

    try {
        await salvarSenhaCriptografada(usuario.idusuario, senhaSalva);
    } catch (error) {
        console.error('Erro ao criptografar a senha no login:', error.message);
    }
    return true;
}

// Roda quando o servidor liga: criptografa de uma vez as senhas antigas que sobraram
export async function criptografarSenhasAntigas() {
    // O hash tem 60 letras, então a coluna não pode ter um limite menor que isso
    try {
        await pool.query('ALTER TABLE usuario ALTER COLUMN senhausuario TYPE TEXT');
    } catch (error) {
        console.error('Erro ao ajustar a coluna da senha:', error.message);
    }

    try {
        const result = await pool.query('SELECT idusuario, senhausuario FROM usuario');
        let total = 0;

        for (const usuario of result.rows) {
            if (usuario.senhausuario && !estaCriptografada(usuario.senhausuario)) {
                await salvarSenhaCriptografada(usuario.idusuario, usuario.senhausuario);
                total++;
            }
        }

        if (total > 0) {
            console.log(`Senhas antigas criptografadas: ${total}`);
        }
    } catch (error) {
        console.error('Erro ao criptografar as senhas antigas:', error.message);
    }
}
