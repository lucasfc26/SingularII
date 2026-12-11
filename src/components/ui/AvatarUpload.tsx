import { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { Avatar } from './Misc';
import { Button } from './Button';
import { AvatarCropper } from './AvatarCropper';
import { assertPhotoFile } from '@/utils/image';

/** Photo picker: the person frames the photo (move and zoom), which is saved as a square data URL (or null to remove). */
export function AvatarUpload({ name, hue, value, onChange, size = 96, disabled }: { name: string; hue?: string; value?: string; onChange: (v: string | null) => void | Promise<void>; size?: number; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // file waiting to be framed in the cropper
  const [pending, setPending] = useState<File | null>(null);

  const pick = (file?: File) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    setError(null);
    try {
      assertPhotoFile(file);
      setPending(file);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const save = async (dataUrl: string) => {
    setBusy(true);
    setError(null);
    try {
      await onChange(dataUrl);
      setPending(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <button type="button" disabled={disabled || busy} onClick={() => input.current?.click()} className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-label="Trocar foto">
        <Avatar name={name || '?'} hue={hue} src={value} size={size} />
        <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100"><Camera className="size-5" /></span>
      </button>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" loading={busy} disabled={disabled} icon={<Camera className="size-4" />} onClick={() => input.current?.click()}>{value ? 'Trocar foto' : 'Adicionar foto'}</Button>
          {value && <Button type="button" size="sm" variant="ghost" disabled={disabled || busy} icon={<Trash2 className="size-4" />} onClick={() => onChange(null)}>Remover</Button>}
        </div>
        <p className="text-xs text-muted">PNG, JPG ou WebP. Você ajusta o enquadramento antes de salvar.</p>
        {error && <p className="text-xs text-danger" role="alert">{error}</p>}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <AvatarCropper file={pending} onCancel={() => setPending(null)} onConfirm={save} />
    </div>
  );
}
