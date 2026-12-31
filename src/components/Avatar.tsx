"use client";
import { useState } from "react";
import { getInitials } from "./avatar-logic.mjs";

export { getInitials };

/**
 * Circular avatar: photo when provided (and it loads), otherwise
 * first+last initials on the brand gradient. Decorative by default
 * (aria-hidden) because the name is normally shown next to it; pass
 * `label` when the avatar stands alone.
 */
export default function Avatar({
  name, email, photoUrl, size = 36, label, className = "",
}: {
  name?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  size?: number;
  label?: string;
  className?: string;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = Boolean(photoUrl) && !photoFailed;
  const fontSize = Math.max(11, Math.round(size * 0.38));
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}
      style={{ width: size, height: size }}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- avatar host varies (Google/Supabase)
        <img src={photoUrl ?? undefined} alt="" width={size} height={size}
          className="h-full w-full rounded-full object-cover ring-2 ring-brand-200 dark:ring-brand-800"
          onError={() => setPhotoFailed(true)} />
      ) : (
        <span
          className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-ajrak-red to-ajrak-indigo font-extrabold text-white"
          style={{ fontSize }}
        >
          {getInitials(name ?? "", email ?? "")}
        </span>
      )}
    </span>
  );
}
