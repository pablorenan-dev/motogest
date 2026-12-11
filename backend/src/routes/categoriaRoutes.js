import express from 'express';
import { listarCategorias, alterarCategoria } from '../controllers/categoriaController.js';

const router = express.Router();
router.get('/', listarCategorias);
router.post('/', alterarCategoria);
router.put('/:categoria', alterarCategoria);
router.delete('/:categoria', alterarCategoria);
router.post('/:categoria/subcategorias', alterarCategoria);
router.put('/:categoria/subcategorias/:subcategoria', alterarCategoria);
router.delete('/:categoria/subcategorias/:subcategoria', alterarCategoria);
export default router;
