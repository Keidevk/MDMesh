import { useEffect, useRef, useState } from 'react';
import { Button, ButtonAnchor, Callout, CopyField, Field, Input, Modal, QrCode } from '@mdmesh/console';
import {
  createPhotoSession,
  getPhotoSession,
  photoCaptureUrl,
  type PhotoSlot,
} from './api';

const PHONE_BASE_KEY = 'tienda.phone.base';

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

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Inténtalo de nuevo.';
}

interface PhoneSlotsLinkProps {
  /** Slots to photograph on the phone. Each key is returned with its photo; titles are shown on the phone. */
  slots: PhotoSlot[];
  title: string;
  description: string;
  idleLabel?: string;
  onPhotos: (photos: Record<string, string>) => void;
  onError: (message: string) => void;
}

/**
 * Links a phone to capture one or more photos for the open form (IMEI labels, personal reference cédula copies).
 * Same flow as the client photo link: create a short-lived session, show its link/QR, poll it and apply the photos.
 */
export function PhoneSlotsLink({
  slots,
  title,
  description,
  idleLabel = 'Vincular celular',
  onPhotos,
  onError,
}: PhoneSlotsLinkProps) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [sentSlots, setSentSlots] = useState<PhotoSlot[]>([]);
  const [base, setBase] = useState(defaultPhoneBase);
  const [baseInput, setBaseInput] = useState(defaultPhoneBase);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [pollError, setPollError] = useState('');
  const [received, setReceived] = useState<Record<string, boolean>>({});
  const applied = useRef<Record<string, string>>({});
  const onPhotosRef = useRef(onPhotos);
  onPhotosRef.current = onPhotos;

  const activeKeys = sentSlots.map((slot) => slot.key);
  const complete = activeKeys.length > 0 && activeKeys.every((key) => received[key]);
  const url = token ? photoCaptureUrl(token, base) : '';
  const slotsSignature = slots.map((slot) => slot.key).join('|');
  const sentSignature = sentSlots.map((slot) => slot.key).join('|');

  // If the form changes which photos it needs (for example switching Cliente existente → Cliente nuevo), the old
  // link no longer fits: drop it so the next "Vincular celular" opens the right cards on the phone.
  useEffect(() => {
    if (token && slotsSignature !== sentSignature) {
      setToken(null);
      setSentSlots([]);
      setReceived({});
      setExpired(false);
      setOpen(false);
      applied.current = {};
    }
  }, [token, slotsSignature, sentSignature]);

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
    if (slots.length === 0) {
      onError('No hay fotos para tomar en este formulario.');
      return;
    }
    commitBase();
    setBusy(true);
    setPollError('');
    try {
      const snapshot = slots.map((slot) => ({ ...slot }));
      const session = await createPhotoSession(snapshot);
      applied.current = {};
      setSentSlots(snapshot);
      setToken(session.token);
      setReceived({});
      setExpired(false);
      setOpen(true);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!token || sentSlots.length === 0) return;
    let alive = true;
    let timer = 0;
    const keys = sentSlots.map((slot) => slot.key);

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
        const photos = session.photos ?? {};
        const flags: Record<string, boolean> = {};
        const patch: Record<string, string> = {};
        for (const key of keys) {
          const data = photos[key];
          flags[key] = !!data;
          if (data && data !== applied.current[key]) {
            applied.current[key] = data;
            patch[key] = data;
          }
        }
        setReceived(flags);
        if (Object.keys(patch).length > 0) {
          onPhotosRef.current(patch);
        }
        if (keys.every((key) => !!photos[key])) {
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
  }, [token, sentSlots]);

  const label = !token || expired
    ? idleLabel
    : complete
      ? 'Fotos del celular recibidas'
      : 'Ver enlace del celular';

  return (
    <>
      <div className="x-tienda-phonelink x-tienda-clientform__wide">
        <div>
          <p className="x-tienda-sectionlabel">{title}</p>
          <p className="x-tienda-phonelink__hint">{description}</p>
        </div>
        <Button
          variant={token && !expired ? 'secondary' : 'primary'}
          onClick={() => {
            if (token && !expired) setOpen(true);
            else void start();
          }}
          disabled={busy || slots.length === 0}
        >
          {busy ? 'Generando enlace…' : label}
        </Button>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Tomar fotos desde el celular"
        description="Abre el enlace en el teléfono y toma las fotos indicadas; aparecerán en este formulario."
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
                {sentSlots.map((slot) => (
                  <PhoneStatus key={slot.key} done={!!received[slot.key]} label={slot.title} />
                ))}
              </ul>

              {complete ? (
                <Callout tone="ok">
                  Todas las fotos ya llegaron. Revisa las vistas previas en el formulario y guarda los cambios.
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
