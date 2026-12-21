import express from 'express';
import { getContatos, criarContato, editarContato, deletarContato, vincularMoto, desvincularMoto } from '../controllers/contatoController.js';
import { conferirOrganizacao, conferirRegistro } from '../middlewares/conferirOrganizacao.js';

const router = express.Router();

// Só passa quem é dono do que está pedindo
router.param('idOrganizacao', conferirOrganizacao);
router.param('idContato', conferirRegistro('contato', 'idcontato'));
router.param('idMoto', conferirRegistro('moto', 'idmoto'));

router.get('/:idOrganizacao', getContatos);
router.post('/', criarContato);
router.put('/:idContato', editarContato);
router.delete('/:idContato', deletarContato);
router.post('/:idContato/motos/:idMoto', vincularMoto);
router.delete('/:idContato/motos/:idMoto', desvincularMoto);

export default router;
