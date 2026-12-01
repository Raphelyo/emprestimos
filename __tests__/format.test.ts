import { formatBRL, formatDate, maskDate, parseBRL, parseDateBR } from '../src/lib/format';
import { fillTemplate, normalizeBRPhone, whatsappLink } from '../src/lib/whatsapp';

describe('formatação', () => {
  it('formata BRL', () => {
    expect(formatBRL(1234.5)).toBe('R$ 1.234,50');
    expect(formatBRL('10')).toBe('R$ 10,00');
  });
  it('interpreta valores digitados', () => {
    expect(parseBRL('1.234,56')).toBe(1234.56);
    expect(parseBRL('R$ 10')).toBe(10);
    expect(parseBRL('1234.5')).toBe(1234.5);
    expect(parseBRL('abc')).toBeNaN();
  });
  it('datas dd/mm/aaaa', () => {
    expect(formatDate('2026-12-01')).toBe('01/12/2026');
    expect(parseDateBR('01/12/2026')).toBe('2026-12-01');
    expect(parseDateBR('31/02/2026')).toBeNull();
    expect(maskDate('01122026')).toBe('01/12/2026');
  });
});

describe('whatsapp', () => {
  it('normaliza telefones', () => {
    expect(normalizeBRPhone('(11) 98765-4321')).toBe('5511987654321');
    expect(normalizeBRPhone('+55 11 98765-4321')).toBe('5511987654321');
    expect(normalizeBRPhone('123')).toBeNull();
  });
  it('preenche modelo e gera link', () => {
    const msg = fillTemplate('Oi {nome}, {valor} em {vencimento} ({parcela})', {
      nome: 'Maria Souza',
      valor: 50,
      vencimento: '2026-12-10',
      parcela: '1/3',
    });
    expect(msg).toBe('Oi Maria, R$ 50,00 em 10/12/2026 (1/3)');
    expect(whatsappLink('11987654321', 'a b')).toBe('https://wa.me/5511987654321?text=a%20b');
  });
});
