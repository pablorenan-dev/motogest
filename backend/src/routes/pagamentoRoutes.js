import express from 'express';
import {
    getStatus, getEmpresas, criarEmpresa, getTerminais, criarTerminal,
    postIntencao, getIntencoes, getIntencao, postConsultar, postCancelar
} from '../controllers/pagamentoController.js';

// Todas as rotas usam a organização do token (req.usuario), nunca da URL ou do corpo.
const router = express.Router();

router.get('/status', getStatus);
router.get('/empresas', getEmpresas);
router.post('/empresas', criarEmpresa);
router.get('/terminais', getTerminais);
router.post('/terminais', criarTerminal);
router.get('/intencoes', getIntencoes);
router.post('/intencoes', postIntencao);
router.get('/intencoes/:idIntencao', getIntencao);
router.post('/intencoes/:idIntencao/consultar', postConsultar);
router.post('/intencoes/:idIntencao/cancelar', postCancelar);

export default router;
