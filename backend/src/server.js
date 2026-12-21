import app from '../app.js';
import 'dotenv/config';
import { criptografarSenhasAntigas } from './services/senhaService.js';

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
    criptografarSenhasAntigas();
});