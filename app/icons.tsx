const paths = {
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="4" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="20" cy="12" r="1.8" />
    </g>
  ),
  tune: (
    <>
      <path d="M3 7h4m4 0h10M3 17h10m4 0h4" />
      <circle cx="9" cy="7" r="2" />
      <circle cx="15" cy="17" r="2" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  heart: (
    <path d="M12 20.4 4.4 13a5.9 5.9 0 0 1 0-8 5.7 5.7 0 0 1 7.6.8A5.7 5.7 0 0 1 19.6 5a5.9 5.9 0 0 1 0 8Z" />
  ),
  bookmark: <path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4Z" />,
  note: (
    <>
      <path d="M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7" />
      <path d="m9 15 1-4 8.5-8.5a2.1 2.1 0 0 1 3 3L13 14Z" />
    </>
  ),
  check: <path d="m4 12 5 5L20 6" />,
  plus: <path d="M5 12h14M12 5v14" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="m16 16 5 5" />
    </>
  ),
  right: <path d="m9 6 6 6-6 6" />,
  down: <path d="M5 12h14m-7-7 7 7-7 7" />,
  upload: <path d="M12 15V3M7 8l5-5 5 5M4 15v5h16v-5" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2" />
    </>
  ),
  paw: (
    <>
      <path d="M5 17c0-2 5-7 7-7s7 5 7 7a3.3 3.3 0 0 1-4.7 3 6 6 0 0 0-4.6 0A3.3 3.3 0 0 1 5 17Z" />
      <ellipse cx="8" cy="5.5" rx="1.5" ry="2.5" />
      <ellipse cx="16" cy="5.5" rx="1.5" ry="2.5" />
      <ellipse cx="3" cy="10.5" rx="1.5" ry="2" />
      <ellipse cx="21" cy="10.5" rx="1.5" ry="2" />
    </>
  ),
};

export function Icon({
  name,
  size = 19,
  solid = false,
}: {
  name: keyof typeof paths;
  size?: number;
  solid?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      strokeWidth="1.8"
      fill={solid ? "currentColor" : "none"}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export function Portrait({ id }: { id: number }) {
  return (
    <span className={id <= 6 ? `portrait portrait-${id}` : "portrait custom-portrait"} aria-hidden="true">
      {id > 6 && <Icon name="paw" size={30} />}
    </span>
  );
}
