import { useRef, useState } from 'react';
import { Button, ButtonAnchor, Callout, Modal, useToast } from '@mdmesh/console';
import { CameraCapture, readImageFile } from './clientForm';
import { messageOf, saleDocumentUrl, uploadSaleDocument } from './api';
import { enhanceScan, imagesToPdfDataUrl } from './pdf';
import './tienda.css';

interface SaleDocumentModalProps {
  open: boolean;
  saleId: number | null;
  saleLabel?: string;
  storeId: number | null;
  hasDocument?: boolean;
  onClose: () => void;
  onUploaded?: () => void;
}

/**
 * Scans (or photographs) the signed sale document page by page, turns the pages into one PDF and stores it with the
 * sale and its client.
 */
export function SaleDocumentModal({
  open,
  saleId,
  saleLabel,
  storeId,
  hasDocument,
  onClose,
  onUploaded,
}: SaleDocumentModalProps) {
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setPages([]);
    setError('');
    setBusy(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const addPage = async (dataUrl: string) => {
    setError('');
    try {
      const scanned = await enhanceScan(dataUrl);
      setPages((current) => [...current, scanned]);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      await addPage(await readImageFile(file));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (saleId == null || storeId == null) return;
    if (pages.length === 0) {
      setError('Toma o sube al menos una foto del documento firmado.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const pdf = await imagesToPdfDataUrl(pages);
      await uploadSaleDocument(saleId, pdf, `venta-${saleId}.pdf`, storeId);
      toast.push('ok', 'Documento guardado', 'El PDF firmado quedó almacenado en la venta y en el cliente.');
      reset();
      onUploaded?.();
      onClose();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={close}
        title="Documento de venta firmado"
        description={
          saleLabel
            ? `${saleLabel} · escanea el documento firmado y guárdalo como PDF en el cliente.`
            : 'Escanea el documento firmado y guárdalo como PDF en el cliente.'
        }
        size="lg"
        dismissOnBackdrop={false}
        footer={
          <>
            <Button onClick={close}>Cerrar</Button>
            <Button variant="primary" onClick={() => void save()} disabled={busy || pages.length === 0}>
              {busy ? 'Guardando…' : 'Guardar PDF'}
            </Button>
          </>
        }
      >
        <div className="x-tienda-scan">
          {error ? (
            <Callout tone="alert" role="alert">
              {error}
            </Callout>
          ) : null}
          {hasDocument && saleId != null ? (
            <Callout tone="ok">
              <div className="x-tienda-error">
                <span>Esta venta ya tiene un documento almacenado. Puedes reemplazarlo con uno nuevo.</span>
                <ButtonAnchor
                  href={saleDocumentUrl(saleId, storeId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  size="sm"
                >
                  Abrir documento
                </ButtonAnchor>
              </div>
            </Callout>
          ) : null}
          <div className="x-tienda-scan__actions">
            <Button variant="primary" onClick={() => setCameraOpen(true)} disabled={busy}>
              Tomar foto
            </Button>
            <Button onClick={() => fileInput.current?.click()} disabled={busy}>
              Subir imagen
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label="Subir imagen del documento de venta"
              hidden
              onChange={(e) => {
                void chooseFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
          {pages.length === 0 ? (
            <p className="x-tienda-scan__hint">
              Toma una foto por cada página del documento firmado. Las páginas se convierten en un solo PDF con
              apariencia de escaneo.
            </p>
          ) : (
            <ol className="x-tienda-scan__pages" aria-label="Páginas escaneadas">
              {pages.map((page, index) => (
                <li key={`${index}-${page.slice(-16)}`} className="x-tienda-scan__page">
                  <img src={page} alt={`Página ${index + 1} del documento`} />
                  <div className="x-tienda-scan__pagebar">
                    <span>Página {index + 1}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setPages((current) => current.filter((_, i) => i !== index))}
                    >
                      Quitar
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </Modal>
      {cameraOpen ? (
        <CameraCapture
          title="Escanear documento de venta"
          hint="Ubica la página del documento firmado dentro del recuadro y toma la foto."
          initialFacing="environment"
          onClose={() => setCameraOpen(false)}
          onCapture={(url) => {
            setCameraOpen(false);
            void addPage(url);
          }}
        />
      ) : null}
    </>
  );
}
