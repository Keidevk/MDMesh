import { useEffect, useId, useRef, useState } from 'react';
import { Button, Callout, Field, Input, Modal, Textarea } from '@mdmesh/console';
import { type ClientInput } from './api';
import { PhoneSlotsLink } from './phoneCapture';

export interface ClientDraft {
  fullName: string;
  documentNumber: string;
  address: string;
  email: string;
  photo: string | null;
  /** Front side of the identity document (cédula). */
  documentPhoto: string | null;
  /** Back side of the identity document (cédula). */
  documentBackPhoto: string | null;
  /** Copy of the RIF. */
  rifPhoto: string | null;
}

export const EMPTY_CLIENT: ClientDraft = {
  fullName: '',
  documentNumber: '',
  address: '',
  email: '',
  photo: null,
  documentPhoto: null,
  documentBackPhoto: null,
  rifPhoto: null,
};

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_PHOTO_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_PHOTO_EDGE = 1600;

type Facing = 'environment' | 'user';

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    image.src = src;
  });
}

/** Draw any image or video frame as a JPEG, scaled down to a phone-friendly size and the server's 5 MB limit. */
function drawToJpeg(source: CanvasImageSource, width: number, height: number): string {
  const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo procesar la imagen.');
  // A white background keeps transparent PNGs readable once they become JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  let quality = 0.86;
  let data = canvas.toDataURL('image/jpeg', quality);
  while (data.length > MAX_PHOTO_BYTES && quality > 0.35) {
    quality = Math.max(0.35, quality - 0.1);
    data = canvas.toDataURL('image/jpeg', quality);
  }
  if (data.length > MAX_PHOTO_BYTES) {
    throw new Error('La imagen es demasiado grande. Intenta con otra foto.');
  }
  return data;
}

/** Read a picked image as a data URL and normalize it to a JPEG the server accepts. */
export async function readImageFile(file: File): Promise<string> {
  if (file.type && !file.type.startsWith('image/')) {
    return Promise.reject(new Error('Usa una imagen JPG, PNG o WebP.'));
  }
  if (file.size > MAX_PHOTO_SOURCE_BYTES) {
    return Promise.reject(new Error('La imagen supera los 25 MB.'));
  }
  const dataUrl = await readAsDataUrl(file);
  const image = await loadImage(dataUrl);
  return drawToJpeg(image, image.naturalWidth || image.width, image.naturalHeight || image.height);
}

export function draftToInput(draft: ClientDraft): ClientInput {
  return {
    fullName: draft.fullName,
    documentNumber: draft.documentNumber,
    address: draft.address,
    email: draft.email.trim() || null,
    photo: draft.photo,
    documentPhoto: draft.documentPhoto,
    documentBackPhoto: draft.documentBackPhoto,
    rifPhoto: draft.rifPhoto,
  };
}

function cameraErrorText(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'No hay permiso para usar la cámara. Actívalo en el navegador o usa “Subir foto”.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No se encontró una cámara en este dispositivo. Usa “Subir foto” para elegir una imagen.';
  }
  if (name === 'NotReadableError') {
    return 'La cámara está siendo usada por otra aplicación. Ciérrala e inténtalo de nuevo.';
  }
  return 'No se pudo abrir la cámara. Usa “Subir foto” para elegir una imagen del dispositivo.';
}

interface CameraCaptureProps {
  title: string;
  hint: string;
  initialFacing?: Facing;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

/**
 * Full-screen camera capture used from the client form. The phone opens its rear camera (or its front camera for
 * the buyer's photo), the shot is processed in the browser and handed back as a data URL. When the browser cannot
 * use the camera, a file picker is offered so the form still works.
 */
export function CameraCapture({ title, hint, initialFacing = 'environment', onClose, onCapture }: CameraCaptureProps) {
  const video = useRef<HTMLVideoElement>(null);
  const fallbackInput = useRef<HTMLInputElement>(null);
  const [facing, setFacing] = useState<Facing>(initialFacing);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    setReady(false);
    setError('');

    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      setError('Este navegador no permite abrir la cámara. Usa “Subir foto” para elegir una imagen.');
      return;
    }

    media
      .getUserMedia({
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      .then((next) => {
        if (cancelled) {
          next.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = next;
        const element = video.current;
        if (!element) return;
        element.srcObject = next;
        void element.play().then(
          () => setReady(true),
          () => setReady(true),
        );
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(cameraErrorText(e));
      });

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (video.current) video.current.srcObject = null;
    };
  }, [facing]);

  const capture = () => {
    const element = video.current;
    if (!element || !element.videoWidth || !element.videoHeight) {
      setError('La cámara todavía no está lista. Espera un momento e inténtalo de nuevo.');
      return;
    }
    try {
      onCapture(drawToJpeg(element, element.videoWidth, element.videoHeight));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo tomar la foto.');
    }
  };

  const chooseFallback = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      onCapture(await readImageFile(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la imagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description="Toma la foto con la cámara del teléfono; se cargará automáticamente en el formulario."
      size="lg"
      dismissOnBackdrop={false}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button onClick={() => setFacing((current) => (current === 'environment' ? 'user' : 'environment'))}>
            Cambiar cámara
          </Button>
          {error ? (
            <Button variant="primary" onClick={() => fallbackInput.current?.click()} disabled={busy}>
              Elegir imagen
            </Button>
          ) : (
            <Button variant="primary" onClick={capture} disabled={!ready}>
              Tomar foto
            </Button>
          )}
        </>
      }
    >
      <div className="x-tienda-camera">
        {error ? (
          <Callout tone="alert" role="alert">
            {error}
          </Callout>
        ) : (
          <video
            ref={video}
            className="x-tienda-camera__video"
            autoPlay
            muted
            playsInline
            aria-label="Vista de la cámara"
          />
        )}
        <p className="x-tienda-camera__hint">{hint}</p>
        <input
          ref={fallbackInput}
          type="file"
          accept="image/*"
          capture={facing}
          aria-label={title}
          hidden
          onChange={(e) => void chooseFallback(e.target.files?.[0])}
        />
      </div>
    </Modal>
  );
}

interface PhotoInputProps {
  label: string;
  help: string;
  alt: string;
  value: string | null;
  existingUrl?: string;
  facing: Facing;
  hint: string;
  onChange: (value: string | null) => void;
  onError: (message: string) => void;
}

/** One photo of a form: camera capture, file upload, a preview and the option to clear a new pick. */
export function PhotoInput({
  label,
  help,
  alt,
  value,
  existingUrl,
  facing,
  hint,
  onChange,
  onError,
}: PhotoInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [cameraOpen, setCameraOpen] = useState(false);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(await readImageFile(file));
    } catch (e) {
      onError(e instanceof Error ? e.message : 'No se pudo leer la imagen.');
    }
  };

  return (
    <Field label={label} id={id} help={help}>
      <div className="x-tienda-photo">
        <PhotoPreview src={value ?? existingUrl} alt={alt} />
        <div className="x-tienda-photo__buttons">
          <Button size="sm" variant="primary" onClick={() => setCameraOpen(true)}>
            Tomar foto
          </Button>
          <Button size="sm" onClick={() => input.current?.click()}>
            Subir foto
          </Button>
          {value ? (
            <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
              Quitar
            </Button>
          ) : null}
        </div>
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/*"
          aria-label={label}
          hidden
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {cameraOpen ? (
        <CameraCapture
          title={label}
          hint={hint}
          initialFacing={facing}
          onClose={() => setCameraOpen(false)}
          onCapture={(url) => {
            onChange(url);
            setCameraOpen(false);
          }}
        />
      ) : null}
    </Field>
  );
}

interface ClientFieldsProps {
  value: ClientDraft;
  onChange: (next: ClientDraft) => void;
  /** The stored image, shown while no new one is picked. */
  existingPhotoUrl?: string;
  existingDocumentPhotoUrl?: string;
  existingDocumentBackPhotoUrl?: string;
  existingRifPhotoUrl?: string;
  /** The sale dialog shows one combined phone link for the client, RIF and references instead. */
  showPhoneLink?: boolean;
  onError?: (message: string) => void;
}

/** The buyer's identity fields and photos, shared by the client editor and the sale dialog. */
export function ClientFields({
  value,
  onChange,
  existingPhotoUrl,
  existingDocumentPhotoUrl,
  existingDocumentBackPhotoUrl,
  existingRifPhotoUrl,
  showPhoneLink = true,
  onError,
}: ClientFieldsProps) {
  const update = (key: keyof ClientDraft, next: string | null) => onChange({ ...value, [key]: next });
  const fail = (message: string) => onError?.(message);

  return (
    <div className="x-tienda-clientform">
      <Field label="Nombre completo">
        <Input value={value.fullName} onChange={(e) => update('fullName', e.target.value)} autoFocus />
      </Field>
      <Field label="Documento de identidad">
        <Input
          value={value.documentNumber}
          onChange={(e) => update('documentNumber', e.target.value)}
          placeholder="Número de cédula"
          mono
        />
      </Field>
      <Field label="Correo electrónico" className="x-tienda-clientform__wide">
        <Input
          type="email"
          value={value.email}
          onChange={(e) => update('email', e.target.value)}
          placeholder="cliente@correo.com"
          autoComplete="off"
        />
      </Field>
      <Field label="Dirección de vivienda" className="x-tienda-clientform__wide">
        <Textarea
          value={value.address}
          onChange={(e) => update('address', e.target.value)}
          rows={2}
          placeholder="Calle, número, barrio, ciudad"
        />
      </Field>

      {showPhoneLink ? (
        <PhoneSlotsLink
          title="Fotos desde el celular"
          description="Genera un enlace para abrirlo en el celular y tomar ahí la foto del cliente, la cédula por ambos lados y la copia del RIF. Aparecerán en este formulario automáticamente."
          slots={[
            {
              key: 'client',
              title: 'Foto del cliente',
              hint: 'Ubica el rostro del cliente dentro del recuadro, con buena luz y sin gorra.',
              facing: 'user',
            },
            {
              key: 'document',
              title: 'Cédula · frente',
              hint: 'Ubica la parte frontal de la cédula (foto y número) dentro del recuadro.',
              facing: 'environment',
            },
            {
              key: 'document_back',
              title: 'Cédula · reverso',
              hint: 'Gira la cédula y ubica la parte trasera dentro del recuadro.',
              facing: 'environment',
            },
            {
              key: 'rif',
              title: 'Copia de RIF',
              hint: 'Ubica el RIF del cliente dentro del recuadro.',
              facing: 'environment',
            },
          ]}
          onPhotos={(photos) =>
            onChange({
              ...value,
              photo: photos.client ?? value.photo,
              documentPhoto: photos.document ?? value.documentPhoto,
              documentBackPhoto: photos['document_back'] ?? value.documentBackPhoto,
              rifPhoto: photos.rif ?? value.rifPhoto,
            })
          }
          onError={fail}
        />
      ) : null}

      <PhotoInput
        label="Foto del cliente"
        help="Obligatoria al registrar un cliente nuevo."
        alt="Foto del cliente"
        value={value.photo}
        existingUrl={existingPhotoUrl}
        facing="user"
        hint="Ubica el rostro del cliente dentro del recuadro, con buena luz y sin gorra."
        onChange={(next) => update('photo', next)}
        onError={fail}
      />

      <PhotoInput
        label="Cédula - frente"
        help="Copia de la cédula, lado frontal. Obligatoria al registrar un cliente nuevo."
        alt="Frente de la cédula"
        value={value.documentPhoto}
        existingUrl={existingDocumentPhotoUrl}
        facing="environment"
        hint="Ubica la parte frontal de la cédula (foto y número) dentro del recuadro."
        onChange={(next) => update('documentPhoto', next)}
        onError={fail}
      />

      <PhotoInput
        label="Cédula - reverso"
        help="Copia de la cédula, lado trasero. Obligatoria al registrar un cliente nuevo."
        alt="Reverso de la cédula"
        value={value.documentBackPhoto}
        existingUrl={existingDocumentBackPhotoUrl}
        facing="environment"
        hint="Gira la cédula y ubica la parte trasera dentro del recuadro."
        onChange={(next) => update('documentBackPhoto', next)}
        onError={fail}
      />

      <PhotoInput
        label="Copia de RIF"
        help="Obligatoria al registrar un cliente nuevo."
        alt="Copia del RIF"
        value={value.rifPhoto}
        existingUrl={existingRifPhotoUrl}
        facing="environment"
        hint="Ubica el RIF del cliente dentro del recuadro."
        onChange={(next) => update('rifPhoto', next)}
        onError={fail}
      />
    </div>
  );
}

export function PhotoPreview({ src, alt }: { src?: string | null; alt: string }) {
  if (!src) {
    return <span className="x-tienda-photo__empty">Sin foto</span>;
  }
  return <img className="x-tienda-photo__img" src={src} alt={alt} />;
}
