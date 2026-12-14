const STUB_ACCOUNT = {
  id: 'epoch-player',
  nick: 'siiam96',
  kind: 'epoch',
  uuid: 'epoch-demo-0001',
}

if (import.meta.env.DEV) try {
  if (!localStorage.getItem('m-accounts')) {
    localStorage.setItem('m-accounts', JSON.stringify([STUB_ACCOUNT]))
    localStorage.setItem('m-active', STUB_ACCOUNT.id)
  }
  localStorage.setItem('m-mil-ever', '1')
  localStorage.setItem('m-onb-done', '1')
} catch {}
