const icons = {
  home:'M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16H5Zm0-11h14M9 6v1m0 6v3',
  ideas:'M6 14a5 5 0 0 1 1-10 6 6 0 0 1 10 0 5 5 0 0 1 1 10v7H6Zm0 3h12m-8-4L9 9m5 4 1-4',
  meal:'M2 9h20l-3 11H5ZM7 9l4-6m6 6-4-6m-3 10v3m4-3v3',
  heart:'M12 21C5 16 2 12 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 4-3 8-10 13Z',
  check:'M4 12l5 5L20 6', plus:'M12 5v14M5 12h14', minus:'M5 12h14',
  close:'M6 6l12 12M6 18 18 6', back:'M20 12H4m7-7-7 7 7 7',
  clock:'M12 2a10 10 0 1 0 .01 0M12 7v5l3 2',
  reset:'M4 4v6h6M4 10a8.5 8.5 0 1 1 0 6',
  edit:'M4 20l1-5L17 3a3 3 0 0 1 4 4L9 19Zm10-14 4 4',
  flash:'M14 2 4 14h7l-1 8 10-12h-7Z',
  leaf:'M20 3C14 6 6 2 4 12c-1 8 9 11 14 5 3-4 2-10 2-14ZM3 21 15 9',
  spark:'m10 4 2.2 6L18 12l-5.8 2L10 20l-2-6-6-2 6-2ZM19 2v6m-3-3h6m-2 12v4m-2-2h4',
  download:'M12 2v13m-5-5 5 5 5-5M4 15v6h16v-6',
  swap:'M3 7h17l-4-4M21 17H4l4 4',
  arrow:'M3 12h18m-6-6 6 6-6 6',
  steps:'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  bulb:'M9 18h6m-5 3h4M9 15c0-3-4-3-4-7a7 7 0 0 1 14 0c0 4-4 5-4 7Z',
  info:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM12 11v6m0-10v.3',
  chevron:'M6 9l6 6 6-6',
  filter:'M3 6h4m4 0h10M3 18h10m4 0h4M7 4h4v4H7zM13 16h4v4h-4z',
  bookmark:'M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4Z',
  link:'M7 17 18 6M8 6h10v10'
};

export function Icon({ name, size = 18 }: { name: keyof typeof icons; size?: number }) {
  const length = size / 16 + 'rem'
  return <svg width={length} height={length} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={icons[name]} />
  </svg>
}
