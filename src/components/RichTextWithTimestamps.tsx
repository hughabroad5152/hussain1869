import { parseDurationToSeconds } from '../lib/format';

interface RichTextWithTimestampsProps {
  text: string;
  onSeek: (seconds: number) => void;
  className?: string;
}

const TOKEN_REGEX = /(\b\d{1,2}:\d{2}(?::\d{2})?\b|@[a-zA-Z0-9._-]{2,32})/g;

export function RichTextWithTimestamps({
  text,
  onSeek,
  className = '',
}: RichTextWithTimestampsProps) {
  const parts = text.split(TOKEN_REGEX);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(part)) {
          const seconds = parseDurationToSeconds(part);
          return (
            <button
              key={`${part}-${idx}`}
              type="button"
              onClick={() => onSeek(seconds)}
              className="inline font-mono-num text-[#e11d48] dark:text-[#fb7185] hover:underline cursor-pointer"
            >
              {part}
            </button>
          );
        }
        if (/^@[a-zA-Z0-9._-]{2,32}$/.test(part)) {
          return (
            <span
              key={`${part}-${idx}`}
              className="font-semibold text-sky-600 dark:text-sky-400"
            >
              {part}
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}
