document.querySelector('#error').textContent=new URLSearchParams(location.hash.slice(1)).get('message')||'Unknown capture error.';
