import { useState } from 'react';
import { send } from '../api.ts';

export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  if (done) return <p>Thank you.</p>;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send('POST', '/api/newsletter', { email, source: 'footer' }).then(() => setDone(true));
      }}
    >
      <label>
        News by email <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <button type="submit">Join</button>
    </form>
  );
}
