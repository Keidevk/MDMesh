import { useState } from 'react';
import { managementError, saveRole, type Permission, type UserRole } from '../../api/users';
import { Button, Callout, Checkbox, Field, Input, Modal, SearchInput, Textarea } from '../../ui';

export function RoleEditor({
  open = true,
  target,
  permissions,
  onClose,
  onSaved,
}: {
  /** False while it animates closed (the caller keeps it mounted). */
  open?: boolean;
  target: UserRole | 'new';
  permissions: Permission[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<UserRole>(
    target === 'new'
      ? { name: '', description: '', permissions: [] }
      : { ...target, permissions: target.permissions ?? [] },
  );
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await saveRole(draft);
      onSaved();
    } catch (e) {
      setError(managementError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      title={target === 'new' ? 'Nuevo rol' : `Editar ${target.name}`}
      dismissOnBackdrop={false}
      description="Los cambios de permisos se aplican a cada usuario con este rol en su próxima solicitud al servidor."
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <Button size="lg" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button size="lg" variant="primary" type="submit" form="role-form" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar rol'}
          </Button>
        </>
      }
    >
      {error && (
        <Callout tone="alert" role="alert">
          {error}
        </Callout>
      )}
      <form
        id="role-form"
        className="v2-users-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy} className="v2-users-fields">
          <Field label="Nombre del rol">
            <Input
              value={draft.name}
              required
              maxLength={50}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field label="Descripción">
            <Textarea
              value={draft.description ?? ''}
              maxLength={1000}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </Field>
          <fieldset className="v2-users-scope">
            <legend>Permisos ({draft.permissions.length} {draft.permissions.length === 1 ? 'seleccionado' : 'seleccionados'})</legend>
            <SearchInput value={q} onChange={setQ} placeholder="Filtrar permisos" aria-label="Filtrar permisos" />
            <div className="v2-users-choices">
              {permissions
                .filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
                .map((p) => (
                  <Checkbox
                    key={p.id}
                    className="v2-users-choice"
                    checked={draft.permissions.some((v) => v.id === p.id)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        permissions: e.target.checked
                          ? [...draft.permissions, p]
                          : draft.permissions.filter((v) => v.id !== p.id),
                      })
                    }
                    label={
                      <span>
                        {p.name.replace(/_/g, ' ')} <span className="v2-users-choice__code">({p.name})</span>
                      </span>
                    }
                  />
                ))}
            </div>
          </fieldset>
        </fieldset>
      </form>
    </Modal>
  );
}
