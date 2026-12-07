import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CHAVE_DA_MESA } from '../conta/conta-do-cliente';
import { InicioDoCliente } from './inicio-do-cliente';

describe('Início do cliente', () => {
  // Outras telas do cliente guardam o código na aba: cada teste começa sem ele.
  beforeEach(() => sessionStorage.removeItem(CHAVE_DA_MESA));
  afterEach(() => sessionStorage.removeItem(CHAVE_DA_MESA));

  async function links(): Promise<string[]> {
    await TestBed.configureTestingModule({
      imports: [InicioDoCliente],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(InicioDoCliente);
    await fixture.whenStable();
    const pagina = fixture.nativeElement as HTMLElement;
    return [...pagina.querySelectorAll('a')].map((a) => a.getAttribute('href')!);
  }

  it('leva ao cardápio, sem login', async () => {
    expect(await links()).toEqual(['/cliente/cardapio']);
  });

  it('quem entrou pelo QR nesta aba encontra o caminho de volta para a conta', async () => {
    sessionStorage.setItem(CHAVE_DA_MESA, 'abc123');

    expect(await links()).toEqual(['/cliente/conta/abc123', '/cliente/cardapio']);
  });
});
