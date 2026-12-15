try {
  const saved = localStorage.getItem('theme');
  // Varsayılan koyu (neon); açık tema düğmeyle seçilir.
  document.documentElement.classList.toggle('dark', saved !== 'light');
} catch {
  document.documentElement.classList.add('dark');
}
