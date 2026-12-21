import express from 'express';
import { getUsuarios, criarUsuario, editarUsuario, deletarUsuario } from '../controllers/usuarioController.js';
import { conferirOrganizacao, conferirRegistro } from '../middlewares/conferirOrganizacao.js';

const router = express.Router();

// Só passa quem é dono do que está pedindo
router.param('idOrganizacao', conferirOrganizacao);
router.param('idUsuario', conferirRegistro('usuario', 'idusuario'));

router.get('/:idOrganizacao', getUsuarios);
router.post('/', criarUsuario);
router.put('/:idUsuario', editarUsuario);
router.delete('/:idUsuario', deletarUsuario);

export default router;
