// The kiosk background image in the console: the configuration editor's viewer (what is set, with Replace and
// Remove) and the device page's line naming the image the device's configuration specifies. The preview of how the
// launcher will look is KioskPreview.
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getKioskBackgroundImage, type KioskBackgroundImageInfo } from '../../api/configurations';
import { KIOSK_IMAGE_TYPES } from '../../data/kioskBackground';
import { paths } from '../../routes';
import { Button, Card, IconInfo, KeyValueList } from '../../ui';
import { fmtDateTime } from '../../ui/format';
import { fmtBytes } from '../deviceDetailFormat';
import './KioskBackground.css';

/** The same-origin path of a hosted file's URL: the browser loads it from the console's own server (no CORS taint). */
export function hostedPath(url: string): string {
  try {
    const u = new URL(url, window.location.href);
    return `${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}

/** The SHA-256 as people compare it: its first 12 hex characters. */
export const shortSha = (sha: string) => sha.slice(0, 12);


/* ---------------------------------------------------------------------------------------------------------------
   Configuration editor: the field
   --------------------------------------------------------------------------------------------------------------- */

/** The facts of the draft's image file, read from the server (null while there is none or it is loading). */
export function useKioskBackgroundInfo(fileId: number | null | undefined): {
  info: KioskBackgroundImageInfo | null;
  error: string | null;
} {
  const [state, setState] = useState<{ fileId: number; info: KioskBackgroundImageInfo | null; error: string | null } | null>(null);
  useEffect(() => {
    if (fileId == null) return;
    let cancelled = false;
    getKioskBackgroundImage(fileId)
      .then((info) => !cancelled && setState({ fileId, info, error: null }))
      .catch((e: unknown) => {
        if (cancelled) return;
        const msg = e instanceof Error && e.message && !/^error\./.test(e.message) ? e.message : 'No se pudo leer la imagen.';
        setState({ fileId, info: null, error: msg });
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);
  return fileId != null && state?.fileId === fileId ? { info: state.info, error: state.error } : { info: null, error: null };
}

/** What is set (thumbnail and facts, or the legacy URL, or nothing) with Choose/Replace and Remove. */
export function KioskBackgroundField({
  fileId,
  info,
  error,
  legacyUrl,
  readOnly,
  uploading,
  onFile,
  onRemove,
  onBrowse,
  labelId,
}: {
  /** The managed image (draft): an uploaded file id. */
  fileId: number | null | undefined;
  info: KioskBackgroundImageInfo | null;
  error: string | null;
  /** A legacy launcher wallpaper URL, shown when there is no managed image. */
  legacyUrl?: string | null;
  readOnly: boolean;
  uploading: boolean;
  onFile: (file: File) => void;
  onRemove: () => void;
  /** Opens "Uploaded images"; left out, the button isn't shown. */
  onBrowse?: () => void;
  labelId?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const has = fileId != null || !!legacyUrl;

  return (
    <div className="v2-kbg">
      <input
        ref={inputRef}
        type="file"
        accept={KIOSK_IMAGE_TYPES.join(',')}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) onFile(file);
        }}
      />
      {info ? (
        <KioskBackgroundSummary info={info} />
      ) : fileId != null ? (
        <p className="v2-kbg__state" role={error ? 'alert' : 'status'}>
          {error ?? 'Leyendo la imagen…'}
        </p>
      ) : legacyUrl ? (
        <p className="v2-kbg__state">
          URL de fondo de pantalla heredada <span className="v2-mono v2-kbg__url">{legacyUrl}</span>. Los agentes la
          ignoran; elige una imagen para mostrar una.
        </p>
      ) : (
        <p className="v2-kbg__state">Sin imagen: el kiosco muestra su color de fondo.</p>
      )}
      <div className="v2-kbg__actions" role="group" aria-labelledby={labelId}>
        <Button size="sm" onClick={() => inputRef.current?.click()} disabled={readOnly || uploading}>
          {uploading ? 'Subiendo…' : has ? 'Reemplazar imagen' : 'Elegir imagen'}
        </Button>
        {onBrowse ? (
          <Button size="sm" onClick={onBrowse} disabled={readOnly || uploading}>
            Elegir de las subidas
          </Button>
        ) : null}
        {has ? (
          <Button size="sm" onClick={onRemove} disabled={readOnly || uploading}>
            Eliminar
          </Button>
        ) : null}
      </div>
      <details className="v2-kbg__how">
        <summary>Cómo funciona</summary>
        <ul>
          <li>Máximo 10 MB y 16 megapíxeles. La consola reduce las fotos más grandes a 3840 px antes de subirlas.</li>
          <li>El servidor elimina la ubicación, la cámara y otros datos antes de que los dispositivos obtengan la imagen.</li>
          <li>Los dispositivos la descargan solo por HTTPS y la verifican con su SHA-256; si hay algún problema, mantienen el color.</li>
          <li>El texto recibe una placa del color de fondo donde la imagen detrás es recargada, para que siga siendo legible.</li>
          <li>Se aloja en Archivos, donde cualquiera con su enlace puede abrirla: no uses una imagen confidencial.</li>
          <li>Eliminar también borra la URL de imagen de fondo heredada.</li>
        </ul>
      </details>
    </div>
  );
}

/**
 * Whether the thumbnail at `url` failed to load. Tied to the URL that failed, so another image (a replace, or a
 * gallery pick) gets its own thumbnail instead of "Vista previa no disponible" from the one before.
 */
function useBrokenImage(url: string): [boolean, () => void] {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  return [brokenUrl === url, () => setBrokenUrl(url)];
}

/** Thumbnail and facts of the current image. */
export function KioskBackgroundSummary({ info }: { info: KioskBackgroundImageInfo }) {
  const [broken, setBroken] = useBrokenImage(info.url);
  const dims = `${info.width} × ${info.height}`;
  return (
    <div className="v2-kbg__summary">
      {broken ? (
        <div className="v2-kbg__thumb v2-kbg__thumb--missing">Vista previa no disponible</div>
      ) : (
        <img
          className="v2-kbg__thumb"
          src={hostedPath(info.url)}
          alt={`Fondo actual del kiosco: ${info.name}, ${dims} píxeles`}
          width={160}
          height={100}
          loading="lazy"
          onError={setBroken}
        />
      )}
      <div className="v2-kbg__facts">
        <KeyValueList
          variant="rail"
          items={[
            { key: 'name', label: 'Archivo', value: <span className="v2-kbg__name">{info.name}</span> },
            { key: 'size', label: 'Tamaño', value: `${dims} px · ${fmtBytes(info.size)} · ${info.format}` },
            { key: 'uploaded', label: 'Subida', value: fmtDateTime(info.uploadTime ?? undefined) },
            {
              key: 'sha',
              label: 'SHA-256',
              mono: true,
              value: (
                <span title={info.sha256} aria-label={`SHA-256 que empieza por ${shortSha(info.sha256)}`}>
                  {shortSha(info.sha256)}
                </span>
              ),
            },
          ]}
        />
        {info.fromAnotherAccount ? (
          <p className="v2-kbg__note">
            <IconInfo size={14} /> Una imagen de la cuenta principal, de la cual se copió esta configuración. Reemplázala
            para usar una imagen de esta cuenta.
          </p>
        ) : info.hasMetadata ? (
          <p className="v2-kbg__note">
            <IconInfo size={14} /> Sus datos de ubicación y cámara se eliminan al guardar.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------
   Device page
   --------------------------------------------------------------------------------------------------------------- */

/** The background image the device's configuration specifies (what the device shows isn't reported yet). */
export function DeviceKioskBackground({
  image,
  configurationId,
  configName,
}: {
  image: { url: string; sha256: string };
  configurationId: number | null | undefined;
  configName: string | undefined;
}) {
  const titleId = useId();
  const [broken, setBroken] = useBrokenImage(image.url);
  const name = configName ?? 'Su configuración';
  return (
    <Card aria-labelledby={titleId} className="v2-kbg-device">
      {broken ? null : (
        <img
          className="v2-kbg-device__thumb"
          src={hostedPath(image.url)}
          alt="Imagen de fondo del kiosco"
          width={72}
          height={48}
          loading="lazy"
          onError={setBroken}
        />
      )}
      <div className="v2-kbg-device__body">
        <h2 id={titleId} className="v2-kbg-device__title">
          Fondo del kiosco
        </h2>
        <p className="v2-kbg-device__text">
          {configurationId != null ? <Link to={paths.configuration(configurationId)}>{name}</Link> : name} establece la imagen{' '}
          <span className="v2-mono" title={image.sha256}>
            {shortSha(image.sha256)}
          </span>
          . Todavía no se informa si el dispositivo la muestra.
        </p>
      </div>
    </Card>
  );
}
