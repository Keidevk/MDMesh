import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  changeOwnPassword,
  IMPERSONATED,
  IMPERSONATED_MESSAGE,
  isTooManyAttempts,
  TOO_MANY_MESSAGE,
  type AuthUser,
} from '../../api/auth';
import { Button, Callout, Field, IconAlert, Modal, PasswordInput, RuleList, useToast, type Rule } from '../../ui';

/** Also the account editor's minimum (Settings → Users & roles). */
export const MIN_LENGTH = 8;

/**
 * Change your own password (new with the redesign: the v0.3 console had no such form). `PUT /private/users/current` checks
 * the current password server-side; the rules below are the ones the client can check (same minimum as the
 * set-password page). The caller keeps it mounted while it animates closed and gives each opening a new `key`, so
 * every opening starts blank.
 */
export function ChangePasswordModal({ open, user, onClose }: { open: boolean; user: AuthUser | null; onClose: () => void }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrongCurrent, setWrongCurrent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Typed passwords don't outlive the dialog: cleared once it has finished closing (not during its exit motion).
  useEffect(() => {
    if (open) return;
    const t = window.setTimeout(() => {
      setCurrent('');
      setNext('');
      setAgain('');
    }, 300);
    return () => window.clearTimeout(t);
  }, [open]);
  const rulesId = useId();
  const formId = useId();

  const typed = next.length > 0;
  const rules: Rule[] = [
    { key: 'len', label: `Al menos ${MIN_LENGTH} caracteres`, met: typed ? next.length >= MIN_LENGTH : null },
    { key: 'diff', label: 'Diferente de tu contraseña actual', met: typed && current ? next !== current : null },
    { key: 'match', label: 'Ambas contraseñas nuevas coinciden', met: again ? next === again : null },
  ];
  const valid = current.length > 0 && next.length >= MIN_LENGTH && next !== current && next === again;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    if (!user?.id || !user.login) {
      setErr('Tu sesión no tiene los datos de tu cuenta. Cierra sesión, vuelve a entrar y reintenta.');
      return;
    }
    setBusy(true);
    setErr(null);
    setWrongCurrent(false);
    try {
      await changeOwnPassword({ id: user.id, login: user.login }, current, next);
      toast.push('ok', 'Contraseña cambiada', 'Usa la nueva contraseña la próxima vez que inicies sesión.');
      onClose();
    } catch (ex) {
      const m = (ex as Error).message;
      if (m === 'error.password.wrong') setWrongCurrent(true);
      // The current-password check counts as a sign-in for the server's limit (LoginThrottle, v0.3.9).
      else if (isTooManyAttempts(ex)) setErr(TOO_MANY_MESSAGE);
      else if (m === 'error.password.empty') setErr('Ingresa una nueva contraseña.');
      else if (m === IMPERSONATED) setErr(IMPERSONATED_MESSAGE);
      else if (m === 'error.permission.denied') setErr('El servidor rechazó el cambio. Cierra sesión, vuelve a entrar y reintenta.');
      else setErr(m || 'La contraseña no se cambió.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      dismissOnBackdrop={false}
      size="sm"
      title="Cambiar contraseña"
      description={user?.login ? `Para ${user.login}.` : undefined}
      footer={
        <>
          <Button size="lg" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} variant="primary" size="lg" disabled={!valid || busy}>
            {busy ? 'Guardando…' : 'Cambiar contraseña'}
          </Button>
        </>
      }
    >
      <form id={formId} className="v2-settings-pwform" onSubmit={(e) => void submit(e)} noValidate>
        {err ? (
          <Callout tone="alert" role="alert" icon={<IconAlert />}>
            {err}
          </Callout>
        ) : null}
        <Field label="Contraseña actual" error={wrongCurrent ? 'Esa no es tu contraseña actual.' : undefined}>
          <PasswordInput
            size="md"
            autoComplete="current-password"
            toggleLabel="Mostrar contraseña actual"
            value={current}
            onChange={(e) => {
              setCurrent(e.target.value);
              setWrongCurrent(false);
            }}
            required
          />
        </Field>
        <Field label="Nueva contraseña">
          <PasswordInput
            size="md"
            autoComplete="new-password"
            toggleLabel="Mostrar nueva contraseña"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            aria-describedby={rulesId}
            required
          />
        </Field>
        <Field label="Escríbela de nuevo">
          <PasswordInput
            size="md"
            autoComplete="new-password"
            toggleLabel="Mostrar la contraseña escrita de nuevo"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
            aria-describedby={rulesId}
            required
          />
        </Field>
        <RuleList id={rulesId} rules={rules} />
      </form>
    </Modal>
  );
}
