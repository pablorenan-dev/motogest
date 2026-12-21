import express from 'express';
import { getVendas, criarVenda, deletarVenda } from '../controllers/vendaController.js';
import { conferirOrganizacao, conferirRegistro } from '../middlewares/conferirOrganizacao.js';

const router = express.Router();

// Só passa quem é dono do que está pedindo
router.param('idOrganizacao', conferirOrganizacao);
router.param('idVenda', conferirRegistro('venda', 'idvenda'));

router.get('/:idOrganizacao', getVendas);
router.post('/', criarVenda);
router.delete('/:idVenda', deletarVenda);

export default router;
