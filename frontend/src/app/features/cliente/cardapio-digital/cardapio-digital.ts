import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GastraApiService } from '../../../core/api/gastra-api.service';
import { FlagDietetica, ItemCardapio } from '../../../core/api/modelos';
import { mensagensDeErro } from '../../../shared/erros';
import { Folha } from '../../../shared/folha/folha';
import { lerCodigoDaMesa } from '../conta/conta-do-cliente';
import { Icone } from '../../../shared/icone/icone';
import { CATEGORIAS, FLAGS, ICONES_DAS_FLAGS } from '../../../shared/rotulos';

/**
 * UC19 — cardápio digital (RF05). Tela pública: o cliente chega pelo QR code da mesa e não faz login. Não tem
 * função de pedido; o pedido continua sendo feito com o garçom. A lista "Quero pedir" só ajuda o cliente a lembrar
 * o que vai pedir: fica no próprio celular e nunca vai para o servidor, então não identifica ninguém (RN04).
 */
const CHAVE_DA_LISTA = 'gastra.queroPedir';

function lerLista(): number[] {
  try {
    const salva: unknown = JSON.parse(localStorage.getItem(CHAVE_DA_LISTA) ?? '[]');
    return Array.isArray(salva) ? salva.filter((id): id is number => typeof id === 'number') : [];
  } catch {
    return [];
  }
}


@Component({
  selector: 'app-cardapio-digital',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CurrencyPipe, RouterLink, Icone, Folha],
  templateUrl: './cardapio-digital.html',
  styleUrl: './cardapio-digital.scss',
})
export class CardapioDigital {
  private readonly api = inject(GastraApiService);

  /** Número da mesa, quando o cliente chega pelo QR impresso na mesa (?mesa=12). */
  readonly mesa = input<string>();

  protected readonly carregando = signal(true);
  protected readonly erros = signal<string[]>([]);
  protected readonly itens = signal<ItemCardapio[]>([]);
  protected readonly filtros = signal<FlagDietetica[]>([]);
  protected readonly emDetalhe = signal<ItemCardapio | null>(null);
  protected readonly vendoLista = signal(false);

  /** Chegou pela conta da mesa (QR code)? Então a lista já oferece chamar o garçom. */
  protected readonly codigoDaMesa = signal<string | null>(lerCodigoDaMesa());
  protected readonly chamando = signal(false);
  protected readonly garcomChamado = signal(false);
  protected readonly erroAoChamar = signal<string | null>(null);
  protected readonly lista = signal<number[]>(lerLista());

  /** Só os itens que continuam no cardápio: um item retirado some da lista sozinho. */
  protected readonly itensDaLista = computed(() =>
    this.itens().filter((item) => this.lista().includes(item.id)),
  );
  protected readonly totalDaLista = computed(() =>
    this.itensDaLista().reduce((total, item) => total + (item.precoPromocional ?? item.preco), 0),
  );

  protected readonly CATEGORIAS = CATEGORIAS;
  protected readonly FLAGS = FLAGS;
  protected readonly ICONES_DAS_FLAGS = ICONES_DAS_FLAGS;
  protected readonly flagsPossiveis = Object.keys(FLAGS) as FlagDietetica[];

  /** Os filtros combinam entre si: "vegetariano e sem glúten" mostra só o que atende aos dois. */
  protected readonly filtrados = computed(() =>
    this.itens().filter((item) =>
      this.filtros().every((flag) => item.flagsDieteticas.includes(flag)),
    ),
  );

  protected readonly grupos = computed(() =>
    CATEGORIAS.map((categoria) => ({
      ...categoria,
      itens: this.filtrados().filter((item) => item.categoria === categoria.chave),
    })).filter((grupo) => grupo.itens.length > 0),
  );

  /** A seção que o cliente está vendo, destacada nos atalhos. Antes de rolar, é a primeira. */
  private readonly secaoVista = signal<string | null>(null);
  protected readonly secaoAtual = computed(() => {
    const chaves = this.grupos().map((grupo) => grupo.chave as string);
    const vista = this.secaoVista();
    return vista && chaves.includes(vista) ? vista : (chaves[0] ?? null);
  });

  constructor() {
    this.carregar();

    const aoRolar = (): void => this.acompanharRolagem();
    window.addEventListener('scroll', aoRolar, { passive: true });
    inject(DestroyRef).onDestroy(() => window.removeEventListener('scroll', aoRolar));
  }

  /** Enquanto a tela desliza até a seção escolhida, os atalhos do meio do caminho não acendem. */
  private pulando = false;
  private fimDoPulo?: ReturnType<typeof setTimeout>;

  /** Pula para a seção (Entradas, Pratos...) sem o cliente rolar o cardápio inteiro. */
  protected irPara(chave: string): void {
    this.marcarSecao(chave);
    this.pulando = true;
    this.esperarFimDoPulo();
    document.getElementById(`secao-${chave}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private esperarFimDoPulo(): void {
    clearTimeout(this.fimDoPulo);
    this.fimDoPulo = setTimeout(() => (this.pulando = false), 200);
  }

  /** A seção atual é a última cujo título já passou por baixo dos atalhos; no fim da página, a última de todas. */
  private acompanharRolagem(): void {
    if (this.pulando) {
      this.esperarFimDoPulo();
      return;
    }
    const atalhos = document.querySelector('.secoes');
    if (!atalhos) return;
    // Folga maior que a do scroll-margin das seções: a seção para onde o atalho pulou já conta como vista.
    const limite = atalhos.getBoundingClientRect().bottom + 32;
    const chaves = this.grupos().map((grupo) => grupo.chave as string);
    const noFim = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;

    let atual = chaves[0] ?? null;
    for (const chave of chaves) {
      const secao = document.getElementById(`secao-${chave}`);
      if (secao && secao.getBoundingClientRect().top <= limite) atual = chave;
    }
    this.marcarSecao(noFim ? (chaves.at(-1) ?? atual) : atual);
  }

  /** Destaca o atalho e o traz para a vista, se a fileira estiver rolada para o lado. */
  private marcarSecao(chave: string | null): void {
    if (!chave || chave === this.secaoAtual()) {
      this.secaoVista.set(chave);
      return;
    }
    this.secaoVista.set(chave);
    const atalhos = document.querySelector<HTMLElement>('.secoes');
    const atalho = atalhos?.querySelector<HTMLElement>(`[data-secao="${chave}"]`);
    if (atalhos && atalho) {
      atalhos.scrollTo?.({ left: atalho.offsetLeft - (atalhos.clientWidth - atalho.offsetWidth) / 2, behavior: 'smooth' });
    }
  }

  protected alternarFiltro(flag: FlagDietetica): void {
    this.filtros.update((atuais) =>
      atuais.includes(flag) ? atuais.filter((f) => f !== flag) : [...atuais, flag],
    );
  }

  protected limparFiltros(): void {
    this.filtros.set([]);
  }

  protected naLista(item: ItemCardapio): boolean {
    return this.lista().includes(item.id);
  }

  protected alternarNaLista(item: ItemCardapio): void {
    this.lista.update((ids) =>
      ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id],
    );
    this.guardarLista();
  }

  protected limparLista(): void {
    this.lista.set([]);
    this.guardarLista();
    this.vendoLista.set(false);
  }

  protected chamarGarcom(): void {
    const codigo = this.codigoDaMesa();
    if (!codigo || this.chamando()) {
      return;
    }
    this.chamando.set(true);
    this.erroAoChamar.set(null);
    this.api.chamarGarcom(codigo).subscribe({
      next: () => {
        this.chamando.set(false);
        this.garcomChamado.set(true);
      },
      error: (erro: unknown) => {
        this.chamando.set(false);
        this.erroAoChamar.set(mensagensDeErro(erro)[0] ?? 'Não deu para chamar o garçom.');
      },
    });
  }

  private guardarLista(): void {
    try {
      localStorage.setItem(CHAVE_DA_LISTA, JSON.stringify(this.lista()));
    } catch {
      // Sem armazenamento (aba anônima), a lista vale enquanto a página estiver aberta.
    }
  }

  protected carregar(): void {
    this.carregando.set(true);
    this.erros.set([]);
    this.api.listarCardapioDigital().subscribe({
      next: (itens) => {
        this.itens.set(itens);
        this.carregando.set(false);
      },
      error: (erro: unknown) => {
        this.erros.set(mensagensDeErro(erro));
        this.carregando.set(false);
      },
    });
  }
}
