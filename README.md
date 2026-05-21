# Privacy Guard — Extensão Firefox

Extensão WebExtension (Manifest V2) para o Firefox que detecta e exibe em tempo real as principais ameaças à privacidade e rastreamento presentes em páginas web.

---

## Funcionalidades

| Funcionalidade | Descrição |
|---|---|
| **Conexões de terceira parte** | Lista todos os domínios externos contactados pela página, classificados por tipo de recurso (script, image, iframe, etc.) e destaca rastreadores conhecidos |
| **Cookies** | Exibe todos os cookies detectados, classificando-os em: 1ª vs. 3ª parte, sessão vs. persistente, e indicando atributos Secure/SameSite |
| **Supercookies** | Detecta indicadores de HSTS supercookies (HSTS de longa duração de terceiros) e ETag supercookies (ETags de terceiros com padrão de identificador de usuário) |
| **Cookie Syncing** | Identifica tentativas de sincronismo de cookies entre domínios rastreadores via parâmetros de URL com padrão de ID de usuário |
| **Web Storage** | Exibe chaves/tamanhos do `localStorage`, `sessionStorage` e bancos `IndexedDB` presentes na origem da página |
| **Browser Fingerprinting** | Monitora chamadas a Canvas API (`toDataURL`, `getImageData`), WebGL (`getParameter` com `UNMASKED_RENDERER`, `WEBGL_debug_renderer_info`) e AudioContext (`createOscillator`, `createDynamicsCompressor`) |
| **Browser Hijacking** | Detecta scripts com nomes ofuscados, iframes ocultos de domínios externos, redirecionamentos cross-domain e sobrescrita de `window.open` |
| **Privacy Score** | Pontuação de 0 a 100 com metodologia documentada abaixo |

---

## Instalação no Firefox

### Pré-requisitos
- Firefox 109 ou superior (suporte completo a Manifest V2 + `indexedDB.databases()`)

### Modo desenvolvimento (temporário)

1. Abra o Firefox e acesse `about:debugging`
2. Clique em **"Este Firefox"** (ou "This Firefox")
3. Clique em **"Carregar extensão temporária…"** ("Load Temporary Add-on…")
4. Navegue até a pasta do projeto e selecione o arquivo **`manifest.json`**
5. A extensão aparecerá na barra de ferramentas com o ícone de escudo 🛡️

> A extensão temporária é removida ao fechar o Firefox. Para instalar permanentemente, empacote como `.xpi` (veja abaixo).

### Empacotamento como .xpi

```bash
cd roteiro3-techacker
zip -r privacy-guard.xpi . -x "*.git*" -x "README.md"
```

Depois, acesse `about:addons` → ⚙️ → "Instalar extensão a partir de arquivo".

---

## Como usar

1. Navegue até qualquer página web
2. Clique no ícone 🛡️ na barra de ferramentas
3. O painel exibe:
   - **Privacy Score** com nota (A–F) e lista de deduções
   - Contadores rápidos no topo
   - 5 abas de detalhes: Terceiros · Cookies · Storage · Fingerprint · Hijacking
4. Clique **↻ Atualizar** para recarregar os dados da aba atual

---

## Metodologia do Privacy Score

### Pontuação base: **100 pontos**

Deduções aplicadas (cada categoria tem um teto para evitar que um único vetor zere o score):

| Categoria | Deducão por item | Teto |
|---|---|---|
| Domínios de terceira parte | −2 por domínio único | −20 |
| Rastreadores conhecidos | −5 por rastreador único | −25 |
| Canvas fingerprinting | −10 (fixo) | — |
| WebGL fingerprinting | −10 (fixo) | — |
| AudioContext fingerprinting | −10 (fixo) | — |
| Cookies de terceira parte | −3 por cookie | −15 |
| Supercookies detectados | −15 (fixo) | — |
| Cookie syncing | −10 por tentativa | −20 |
| Ameaças de hijacking | −10 por ameaça | −20 |
| Chaves no localStorage | −1 por chave | −10 |

**Score mínimo:** 0

### Escala de notas

| Nota | Faixa | Significado |
|---|---|---|
| A | 85 – 100 | Excelente — página respeita a privacidade |
| B | 70 – 84 | Bom — rastreamento mínimo |
| C | 50 – 69 | Regular — preocupações moderadas |
| D | 30 – 49 | Ruim — rastreamento significativo |
| F | 0 – 29 | Crítico — violações extensas de privacidade |

### Justificativa da metodologia

- **Rastreadores têm peso maior** (−5) que terceiros genéricos (−2) porque possuem intenção explícita de coletar dados do usuário para fins de perfilamento.
- **Fingerprinting recebe −10 fixo por API** pois é uma técnica de rastreamento persistente que sobrevive à limpeza de cookies e ao modo privativo, sendo de difícil mitigação pelo usuário.
- **Supercookies recebem −15 fixo** por serem mecanismos de rastreamento ocultos que o usuário não consegue remover com as ferramentas padrão do navegador.
- **Cookie syncing recebe −10 por tentativa** pois representa a unificação ativa de identidades entre domínios, ampliando o alcance do rastreamento de forma opaca.
- Os tetos por categoria garantem que a pontuação reflita o **conjunto de ameaças** e não apenas um único vetor muito presente.

---

## Estrutura do projeto

```
roteiro3-techacker/
├── manifest.json          — Manifesto da extensão (WebExtension MV2)
├── background/
│   └── background.js      — Script de fundo: webRequest, webNavigation, armazenamento de dados por aba
├── content/
│   ├── content.js         — Content script: injeção, Web Storage, hijacking, relay de mensagens
│   └── injected.js        — Script injetado no mundo da página: hooks de Canvas/WebGL/AudioContext
├── popup/
│   ├── popup.html         — Interface do popup
│   ├── popup.css          — Estilos
│   └── popup.js           — Lógica do popup: leitura de dados, Privacy Score, renderização
├── icons/
│   └── icon.svg           — Ícone da extensão
└── README.md
```

---

## Referências

- [MDN — Sua primeira extensão](https://developer.mozilla.org/pt-BR/docs/Mozilla/Add-ons/WebExtensions/Your_first_WebExtension)
- [MDN — webRequest API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest)
- [EFF — Cover Your Tracks](https://coveryourtracks.eff.org)
- [Am I Unique?](https://amiunique.org)
- [Fingerprintable.org](https://fingerprintable.org)
- [Mozilla Add-ons Blog — Data Collection](https://blog.mozilla.org/addons/2025/10/23/data-collection-consent-changes-for-new-firefox-extensions/)
