try {
  const saved = localStorage.getItem('theme');
  document.documentElement.classList.toggle('dark', saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
} catch {
  // Depolama kapalıysa açık tema kalır.
}
