import express from 'express';
import { getProdutos, getFoto, criarProduto, editarProduto, deletarProduto } from '../controllers/produtoController.js';
import { receberFoto } from '../middlewares/fotoProduto.js';

const router = express.Router();

router.get('/:idOrganizacao', getProdutos);
router.get('/:idproduto/foto', getFoto);
router.post('/', receberFoto, criarProduto);
router.put('/:idproduto', receberFoto, editarProduto);
router.delete('/:idproduto', deletarProduto);

export default router;
