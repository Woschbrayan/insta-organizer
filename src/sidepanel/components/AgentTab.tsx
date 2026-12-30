import { useEffect, useRef, useState } from 'react';
import type { Controller } from '../controller';
import { COMMAND_EXAMPLES } from '../../core/commands';
import { Icon } from './icons';

export function AgentTab({ c }: { c: Controller }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [c.chat.length]);

  return (
    <>
      <section className="hero">
        <span className="eyebrow">Agente</span>
        <h1>Peça em português.<br /><b>Eu leio e você aprova.</b></h1>
      </section>
      <div className="chat" aria-live="polite">
        {c.chat.map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            {m.text}
            {m.card && <ChatCardView c={c} card={m.card} />}
          </div>
        ))}
        <div ref={end} />
      </div>
    </>
  );
}

function ChatCardView({ c, card }: { c: Controller; card: NonNullable<Controller['chat'][number]['card']> }) {
  if (card.kind === 'examples') {
    return (
      <div className="card-in chips">
        {COMMAND_EXAMPLES.map((e) => (
          <button key={e} className="chip" onClick={() => c.sendCommand(e)}>
            {e}
          </button>
        ))}
      </div>
    );
  }
  if (card.kind === 'clarify') {
    return (
      <div className="card-in">
        {card.options.map((o) => (
          <button key={o.label} className="btn btn-ghost btn-sm" style={{ justifyContent: 'flex-start' }} onClick={() => c.sendCommand(o.command, o.label)}>
            {o.label}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="card-in">
      <button className="btn btn-primary btn-sm" onClick={() => c.setView(card.view)}>
        {card.label}
      </button>
    </div>
  );
}

export function Composer({ c }: { c: Controller }) {
  const [text, setText] = useState('');
  const submit = () => {
    if (!text.trim()) return;
    c.sendCommand(text.trim());
    setText('');
  };
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <label className="sr-only" htmlFor="cmd">Comando</label>
      <input id="cmd" className="input" placeholder='Ex.: "Mostra quem não me segue de volta"' value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      {c.batch?.state === 'running' ? (
        <button type="button" className="btn btn-dark" onClick={() => c.sendCommand('Pausa')} aria-label="Pausar lote">
          <Icon name="pause" />
        </button>
      ) : (
        <button type="submit" className="btn btn-primary" aria-label="Enviar comando">
          <Icon name="send" />
        </button>
      )}
    </form>
  );
}
