// Stocksight UI demo interactions

document.querySelectorAll('.range').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.range').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

document.querySelectorAll('.chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
  });
});

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    item.classList.add('active');
  });
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    const input = document.getElementById('searchInput');
    if (input) input.focus();
  }
});

const runBtn = document.querySelector('.card .btn-primary.btn-block');
if (runBtn) {
  runBtn.addEventListener('click', () => {
    runBtn.textContent = 'Analyzing...';
    runBtn.disabled = true;
    setTimeout(() => {
      runBtn.textContent = 'Analysis Complete ✓';
      setTimeout(() => {
        runBtn.textContent = 'Run Full Analysis';
        runBtn.disabled = false;
      }, 1500);
    }, 1400);
  });
}

console.log('Stocksight UI ready.');
