import multer from 'multer';
import sharp from 'sharp';

const receber = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 24, parts: 26, fieldSize: 100_000 }
}).single('foto');

export function receberFoto(req, res, next) {
    if (!req.is('multipart/form-data')) return next();
    receber(req, res, async erro => {
        if (erro) {
            if (erro.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'A foto deve ter até 5 MB.' });
            return res.status(400).json({ error: 'Envio de foto inválido.' });
        }
        if (!req.file) return next();
        try {
            const imagem = sharp(req.file.buffer, { limitInputPixels: 50_000_000 });
            const { format } = await imagem.metadata();
            if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error();
            req.fotoProduto = await imagem.rotate().resize({
                width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true
            }).webp({ quality: 82 }).toBuffer();
            next();
        } catch {
            return res.status(400).json({ error: 'Selecione uma imagem JPG, PNG ou WebP válida, de até 50 megapixels.' });
        }
    });
}
