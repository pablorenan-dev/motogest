import express from 'express';
import { getProdutos, criarProduto, editarProduto, deletarProduto } from '../controllers/produtoController.js';
import { conferirOrganizacao, conferirRegistro } from '../middlewares/conferirOrganizacao.js';

const router = express.Router();

// Só passa quem é dono do que está pedindo
router.param('idOrganizacao', conferirOrganizacao);
router.param('idproduto', conferirRegistro('produto', 'idproduto'));

router.get('/:idOrganizacao', getProdutos);
router.post('/', criarProduto);
router.put('/:idproduto', editarProduto);
router.delete('/:idproduto', deletarProduto);

export default router;