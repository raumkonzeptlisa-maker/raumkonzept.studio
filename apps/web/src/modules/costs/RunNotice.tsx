export function RunNotice({ notice }: { notice: { error: boolean; text: string } | undefined }) {
  return (
    notice && (
      <p
        role={notice.error ? 'alert' : 'status'}
        className={notice.error ? 'text-destructive' : ''}
      >
        {notice.text}
      </p>
    )
  );
}
