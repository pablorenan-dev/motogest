import express from 'express';
import { getOrganizacao, criarOrganizacao, editarOrganizacao, deletarOrganizacao } from '../controllers/organizacaoController.js';
import { conferirOrganizacao } from '../middlewares/conferirOrganizacao.js';

const router = express.Router();

// Só passa quem é dono do que está pedindo
router.param('idOrganizacao', conferirOrganizacao);

router.get('/:idOrganizacao', getOrganizacao);
router.post('/', criarOrganizacao);
router.put('/:idOrganizacao', editarOrganizacao);
router.delete('/:idOrganizacao', deletarOrganizacao);

export default router;
