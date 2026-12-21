import express from 'express';
import { getCompras, criarCompra, deletarCompra } from '../controllers/compraController.js';
import { conferirOrganizacao, conferirRegistro } from '../middlewares/conferirOrganizacao.js';

const router = express.Router();

// Só passa quem é dono do que está pedindo
router.param('idOrganizacao', conferirOrganizacao);
router.param('idCompra', conferirRegistro('compra', 'idcompra'));

router.get('/:idOrganizacao', getCompras);
router.post('/', criarCompra);
router.delete('/:idCompra', deletarCompra);

export default router;
