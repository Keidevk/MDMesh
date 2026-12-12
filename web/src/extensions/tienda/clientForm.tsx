import { useEffect, useId, useRef, useState } from 'react';
import { Button, ButtonAnchor, Callout, CopyField, Field, Input, Modal, QrCode, Textarea } from '@mdmesh/console';
import {
  createPhotoSession,
  getPhotoSession,
  photoCaptureUrl,
  type ClientInput,
} from './api';

export interface ClientDraft {
  fullName: string;
  documentNumber: string;
  address: string;
  photo: string | null;
  /** Front side of the identity document. */
  documentPhoto: string | null;
  /** Back side of the identity document. */
  documentBackPhoto: string | null;
}

export const EMPTY_CLIENT: ClientDraft = {
  fullName: '',
  documentNumber: '',
  address: '',
  photo: null,
  documentPhoto: null,
  documentBackPhoto: null,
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
    photo: draft.photo,
    documentPhoto: draft.documentPhoto,
    documentBackPhoto: draft.documentBackPhoto,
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
function CameraCapture({ title, hint, initialFacing = 'environment', onClose, onCapture }: CameraCaptureProps) {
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

/** One photo of the client form: camera capture, file upload, a preview and the option to clear a new pick. */
function PhotoInput({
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

interface PhonePhotoState {
  client: boolean;
  document: boolean;
  documentBack: boolean;
}

const EMPTY_PHONE_STATE: PhonePhotoState = { client: false, document: false, documentBack: false };

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Inténtalo de nuevo.';
}

const PHONE_BASE_KEY = 'tienda.phone.base';

/** The address the phone should use: the saved LAN address, the deployment's VITE_PHONE_BASE_URL, or this origin. */
function defaultPhoneBase(): string {
  try {
    const saved = localStorage.getItem(PHONE_BASE_KEY);
    if (saved) return saved;
  } catch {
    /* storage may be unavailable; non-fatal */
  }
  const configured = (import.meta.env.VITE_PHONE_BASE_URL as string | undefined)?.trim();
  return (configured || window.location.origin).replace(/\/$/, '');
}

/** A Docker/WSL/loopback address: a phone on the local network cannot usually open it. */
function internalPhoneBase(value: string): boolean {
  try {
    const host = new URL(value).hostname;
    return (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === 'host.docker.internal' ||
      /^127\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    );
  } catch {
    return false;
  }
}

/**
 * Generates a link for the phone. The phone uploads photos to a short-lived server session; while this component is
 * mounted, it polls that session and copies each arriving photo into the client form.
 */
function PhoneCaptureLink({
  onPhotos,
  onError,
}: {
  onPhotos: (photos: Partial<Pick<ClientDraft, 'photo' | 'documentPhoto' | 'documentBackPhoto'>>) => void;
  onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [base, setBase] = useState(defaultPhoneBase);
  const [baseInput, setBaseInput] = useState(defaultPhoneBase);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [pollError, setPollError] = useState('');
  const [received, setReceived] = useState<PhonePhotoState>(EMPTY_PHONE_STATE);
  const applied = useRef<{
    photo?: string | null;
    documentPhoto?: string | null;
    documentBackPhoto?: string | null;
  }>({});
  const onPhotosRef = useRef(onPhotos);
  onPhotosRef.current = onPhotos;

  const complete = received.client && received.document && received.documentBack;
  const url = token ? photoCaptureUrl(token, base) : '';

  const commitBase = () => {
    const raw = baseInput.trim();
    if (!raw) {
      setBaseInput(base);
      return;
    }
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    try {
      const next = new URL(withScheme).origin;
      setBase(next);
      setBaseInput(next);
      try {
        localStorage.setItem(PHONE_BASE_KEY, next);
      } catch {
        /* storage may be unavailable; non-fatal */
      }
    } catch {
      onError('La dirección para el celular no es válida.');
      setBaseInput(base);
    }
  };

  const start = async () => {
    commitBase();
    setBusy(true);
    setPollError('');
    try {
      const session = await createPhotoSession();
      applied.current = {};
      setToken(session.token);
      setReceived(EMPTY_PHONE_STATE);
      setExpired(false);
      setOpen(true);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    let alive = true;
    let timer = 0;

    const poll = async () => {
      try {
        const session = await getPhotoSession(token);
        if (!alive) return;
        if (!session) {
          setExpired(true);
          window.clearInterval(timer);
          return;
        }
        setPollError('');
        setReceived({
          client: !!session.clientPhoto,
          document: !!session.documentPhoto,
          documentBack: !!session.documentBackPhoto,
        });

        const patch: Partial<Pick<ClientDraft, 'photo' | 'documentPhoto' | 'documentBackPhoto'>> = {};
        if (session.clientPhoto && session.clientPhoto !== applied.current.photo) {
          applied.current.photo = session.clientPhoto;
          patch.photo = session.clientPhoto;
        }
        if (session.documentPhoto && session.documentPhoto !== applied.current.documentPhoto) {
          applied.current.documentPhoto = session.documentPhoto;
          patch.documentPhoto = session.documentPhoto;
        }
        if (session.documentBackPhoto && session.documentBackPhoto !== applied.current.documentBackPhoto) {
          applied.current.documentBackPhoto = session.documentBackPhoto;
          patch.documentBackPhoto = session.documentBackPhoto;
        }
        if (Object.keys(patch).length > 0) {
          onPhotosRef.current(patch);
        }
        if (session.clientPhoto && session.documentPhoto && session.documentBackPhoto) {
          window.clearInterval(timer);
        }
      } catch (e) {
        if (alive) setPollError(errorText(e));
      }
    };

    void poll();
    timer = window.setInterval(() => void poll(), 2000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [token]);

  const label = !token || expired
    ? 'Vincular celular'
    : complete
      ? 'Fotos del celular recibidas'
      : 'Ver enlace del celular';

  return (
    <>
      <div className="x-tienda-phonelink x-tienda-clientform__wide">
        <div>
          <p className="x-tienda-sectionlabel">Fotos desde el celular</p>
          <p className="x-tienda-phonelink__hint">
            Genera un enlace para abrirlo en el celular y tomar ahí las tres fotos. Aparecerán en este formulario
            automáticamente.
          </p>
        </div>
        <Button
          variant={token && !expired ? 'secondary' : 'primary'}
          onClick={() => {
            if (token && !expired) setOpen(true);
            else void start();
          }}
          disabled={busy}
        >
          {busy ? 'Generando enlace…' : label}
        </Button>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Tomar fotos desde el celular"
        description="Abre el enlace en el teléfono y toma la foto del cliente, el frente y el reverso del documento."
        dismissOnBackdrop={false}
        footer={<Button onClick={() => setOpen(false)}>Cerrar</Button>}
      >
        <div className="x-tienda-phonelink__dialog">
          {expired ? (
            <Callout tone="alert" role="alert">
              El enlace expiró. Genera uno nuevo para seguir tomando fotos desde el celular.
            </Callout>
          ) : (
            <>
              <p className="x-tienda-phonelink__text">
                Abre este enlace en el celular. La computadora esperará las fotos y las colocará en el formulario.
              </p>
              <Field
                label="Dirección para el celular"
                help="Usa la IP de esta PC en tu red Wi-Fi, por ejemplo http://192.168.1.50:5173. El celular debe estar en la misma red."
              >
                <Input
                  value={baseInput}
                  onChange={(e) => setBaseInput(e.target.value)}
                  onBlur={commitBase}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitBase();
                    }
                  }}
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  mono
                />
              </Field>
              {internalPhoneBase(base) ? (
                <Callout tone="warn" role="alert">
                  Esta dirección parece interna de Docker/WSL. El celular normalmente no puede abrirla. Cambia la
                  dirección por la IP LAN de la PC, por ejemplo http://192.168.68.100:5173.
                </Callout>
              ) : null}
              <CopyField value={url} aria-label="Enlace para tomar fotos en el celular" copyLabel="Copiar enlace" />
              <div className="x-tienda-phonelink__qr" aria-label="Código QR del enlace para el celular">
                <QrCode text={url} />
              </div>
              <p className="x-tienda-phonelink__text">
                También puedes escanear este código QR con la cámara del celular.
              </p>
              <div className="x-tienda-phonelink__buttons">
                <ButtonAnchor href={url} target="_blank" rel="noopener noreferrer" variant="primary">
                  Abrir enlace
                </ButtonAnchor>
                <Button onClick={() => void start()} disabled={busy}>
                  Generar otro enlace
                </Button>
              </div>

              <ul className="x-tienda-phonelink__status" aria-label="Estado de las fotos del celular">
                <PhoneStatus done={received.client} label="Foto del cliente" />
                <PhoneStatus done={received.document} label="Documento - frente" />
                <PhoneStatus done={received.documentBack} label="Documento - reverso" />
              </ul>

              {complete ? (
                <Callout tone="ok">
                  Las tres fotos ya llegaron. Revisa las vistas previas en el formulario y guarda el cliente.
                </Callout>
              ) : (
                <p className="x-tienda-phonelink__waiting" role="status">
                  Esperando fotos… Deja esta ventana abierta mientras las tomas en el celular.
                </p>
              )}
              {pollError ? (
                <Callout tone="alert" role="alert">
                  {pollError}
                </Callout>
              ) : null}
            </>
          )}
        </div>
      </Modal>
    </>
  );
}

function PhoneStatus({ done, label }: { done: boolean; label: string }) {
  return (
    <li className={done ? 'is-done' : undefined}>
      <span aria-hidden="true">{done ? '✓' : '○'}</span>
      {label}
    </li>
  );
}

interface ClientFieldsProps {
  value: ClientDraft;
  onChange: (next: ClientDraft) => void;
  /** The stored image, shown while no new one is picked. */
  existingPhotoUrl?: string;
  existingDocumentPhotoUrl?: string;
  existingDocumentBackPhotoUrl?: string;
  onError?: (message: string) => void;
}

/** The buyer's identity fields and photos, shared by the client editor and the sale dialog. */
export function ClientFields({
  value,
  onChange,
  existingPhotoUrl,
  existingDocumentPhotoUrl,
  existingDocumentBackPhotoUrl,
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
      <Field label="Dirección de vivienda" className="x-tienda-clientform__wide">
        <Textarea
          value={value.address}
          onChange={(e) => update('address', e.target.value)}
          rows={2}
          placeholder="Calle, número, barrio, ciudad"
        />
      </Field>

      <PhoneCaptureLink onPhotos={(photos) => onChange({ ...value, ...photos })} onError={fail} />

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
        label="Documento - frente"
        help="Obligatoria al registrar un cliente nuevo."
        alt="Frente del documento de identidad"
        value={value.documentPhoto}
        existingUrl={existingDocumentPhotoUrl}
        facing="environment"
        hint="Ubica la parte frontal del documento (foto y número) dentro del recuadro."
        onChange={(next) => update('documentPhoto', next)}
        onError={fail}
      />

      <PhotoInput
        label="Documento - reverso"
        help="Obligatoria al registrar un cliente nuevo."
        alt="Reverso del documento de identidad"
        value={value.documentBackPhoto}
        existingUrl={existingDocumentBackPhotoUrl}
        facing="environment"
        hint="Gira el documento y ubica la parte trasera dentro del recuadro."
        onChange={(next) => update('documentBackPhoto', next)}
        onError={fail}
      />
    </div>
  );
}

function PhotoPreview({ src, alt }: { src?: string | null; alt: string }) {
  if (!src) {
    return <span className="x-tienda-photo__empty">Sin foto</span>;
  }
  return <img className="x-tienda-photo__img" src={src} alt={alt} />;
}
