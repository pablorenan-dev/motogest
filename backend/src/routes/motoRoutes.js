import express from 'express';
import { getMotos, criarMoto, editarMoto, deletarMoto } from '../controllers/motoController.js';
import { conferirOrganizacao, conferirRegistro } from '../middlewares/conferirOrganizacao.js';

const router = express.Router();

// Só passa quem é dono do que está pedindo
router.param('idOrganizacao', conferirOrganizacao);
router.param('idMoto', conferirRegistro('moto', 'idmoto'));

router.get('/:idOrganizacao', getMotos);
router.post('/', criarMoto);
router.put('/:idMoto', editarMoto);
router.delete('/:idMoto', deletarMoto);

export default router;
