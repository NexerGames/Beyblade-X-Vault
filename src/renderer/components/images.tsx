import React, { useRef, useState } from 'react';
import { ImagePlus, Maximize2, Trash2 } from 'lucide-react';
import { call, imgSrc } from '../lib/api';
import { Lightbox, VaultImg, useConfirm, useErrorHandler, useToast } from './ui';

import { t as tr } from '../i18n';

async function loadBitmap(file: File): Promise<ImageBitmap> {
  return await createImageBitmap(file);
}

async function toJpeg(bmp: ImageBitmap, max: number, quality: number): Promise<{ data: Uint8Array; w: number; h: number }> {
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return { data: new Uint8Array(await blob.arrayBuffer()), w, h };
}

/** Comprime la foto (máx. 1600 px) y crea una miniatura; se guarda dentro de la base de datos. */
export async function saveImageFile(file: File): Promise<number> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Formato no soportado. Usa JPG, PNG, WEBP o GIF.');
  const bmp = await loadBitmap(file);
  const full = await toJpeg(bmp, 1600, 0.86);
  const thumb = await toJpeg(bmp, 360, 0.8);
  return call('images.save', { data: full.data, mime: 'image/jpeg', thumb: thumb.data, width: full.w, height: full.h, originalName: file.name });
}

export function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp,image/gif';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

/** Imagen principal de una entidad con acciones: añadir, cambiar, eliminar y ampliar. */
export function HeroImage({ owner, ownerId, imageId, ownImage, fallbackUrl, alt, className = 'hero-media' }: { owner: string; ownerId: number; imageId: number | null; ownImage: boolean; fallbackUrl?: string | null; alt?: string; className?: string }) {
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  const confirm = useConfirm();
  const src = imgSrc(imageId) ?? fallbackUrl ?? null;
  const change = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const f = await pickImageFile();
    if (!f) return;
    setBusy(true);
    try {
      const id = await saveImageFile(f);
      await call('images.attach', owner, ownerId, id);
      toast('ok', tr("Imagen guardada"));
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!(await confirm({ title: tr("Eliminar imagen"), message: tr("¿Quitar la imagen personal? (Las imágenes del catálogo no se ven afectadas)"), danger: true, confirmText: tr("Eliminar") }))) return;
    try {
      await call('images.attach', owner, ownerId, null);
    } catch (err) {
      onError(err);
    }
  };
  return (
    <>
      <div className={className} onClick={() => src && setZoom(true)}>
        <VaultImg imageId={imageId} url={fallbackUrl} alt={alt} />
        <div className="media-actions">
          {src && (
            <button className="btn sm icon" title={tr("Ampliar")} onClick={(e) => (e.stopPropagation(), setZoom(true))}>
              <Maximize2 size={14} />
            </button>
          )}
          <button className="btn sm" onClick={change} disabled={busy}>
            <ImagePlus size={14} /> {ownImage ? tr("Cambiar") : tr("Añadir foto")}
          </button>
          {ownImage && (
            <button className="btn sm icon danger" title={tr("Eliminar imagen")} onClick={remove}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
      {zoom && src && <Lightbox src={src} onClose={() => setZoom(false)} />}
    </>
  );
}

export function ImageUploadButton({ onSaved, label = tr("Añadir imagen") }: { onSaved: (id: number) => void; label?: string }) {
  const [busy, setBusy] = useState(false);
  const onError = useErrorHandler();
  const ref = useRef(false);
  return (
    <button
      type="button"
      className="btn sm"
      disabled={busy}
      onClick={async () => {
        if (ref.current) return;
        ref.current = true;
        try {
          const f = await pickImageFile();
          if (!f) return;
          setBusy(true);
          onSaved(await saveImageFile(f));
        } catch (e) {
          onError(e);
        } finally {
          setBusy(false);
          ref.current = false;
        }
      }}
    >
      <ImagePlus size={14} /> {label}
    </button>
  );
}
