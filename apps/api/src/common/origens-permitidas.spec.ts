import { origemPermitida } from './origens-permitidas';

describe('origemPermitida (acesso de outro PC da rede)', () => {
  const antes = process.env.WEB_ORIGIN;
  beforeAll(() => (process.env.WEB_ORIGIN = 'http://localhost:3010'));
  afterAll(() => (process.env.WEB_ORIGIN = antes));

  it('aceita a tela aberta nesta máquina e de outro PC da rede local, na porta do web', () => {
    expect(origemPermitida('http://localhost:3010')).toBe(true);
    expect(origemPermitida('http://192.168.1.193:3010')).toBe(true);
    expect(origemPermitida('http://10.0.5.20:3010')).toBe(true);
    expect(origemPermitida('http://172.20.1.2:3010')).toBe(true);
    expect(origemPermitida('http://ME-00274N:3010')).toBe(true);
    expect(origemPermitida(undefined)).toBe(true);
  });

  it('recusa site de fora, outra porta e IP público', () => {
    expect(origemPermitida('https://site-qualquer.com')).toBe(false);
    expect(origemPermitida('http://evil.example.com:3010')).toBe(false);
    expect(origemPermitida('http://192.168.1.193:8080')).toBe(false);
    expect(origemPermitida('http://8.8.8.8:3010')).toBe(false);
    expect(origemPermitida('http://172.32.0.1:3010')).toBe(false);
  });
});
