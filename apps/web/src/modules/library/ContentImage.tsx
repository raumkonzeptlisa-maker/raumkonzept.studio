import type { RecordRegister } from '@interior-studio/io';
import { useEffect, useState } from 'react';

/** Zeigt ein Bild aus einer Bibliothek, sobald es da ist. */
export function ContentImage(props: {
  register: RecordRegister;
  sha256: string;
  alt: string;
  className?: string;
}) {
  const { register, sha256, alt, className } = props;
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let current: string | undefined;
    let wanted = true;
    register.download(sha256).then(
      (content) => {
        if (!wanted) return;
        current = URL.createObjectURL(content);
        setUrl(current);
      },
      () => undefined,
    );
    return () => {
      wanted = false;
      setUrl(undefined);
      if (current) URL.revokeObjectURL(current);
    };
  }, [register, sha256]);
  return url ? <img src={url} alt={alt} className={className} /> : <span className={className} />;
}
