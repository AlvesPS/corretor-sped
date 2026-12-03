/*
 * Corretor SPED — motor de validação e correção
 * EFD ICMS/IPI e EFD-Contribuições
 *
 * Funciona no navegador (window.SpedEngine) e no Node (require).
 * Todo o processamento é local: nenhum dado sai da máquina.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SpedEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = '1.0.0';
  const MAX_LOG_POR_CATEGORIA = 3000;

  const TIPOS = {
    ICMS: { nome: 'EFD ICMS/IPI', blocos: ['0', 'B', 'C', 'D', 'E', 'G', 'H', 'K', '1', '9'] },
    CONTRIB: { nome: 'EFD-Contribuições', blocos: ['0', 'A', 'C', 'D', 'F', 'I', 'M', 'P', '1', '9'] },
  };

  const OPCOES_PADRAO = {
    reordenarBlocos: true,        // coloca blocos na ordem do leiaute e recria X001/X990
    recalcularTotais: true,       // recalcula X990, 9900, 9990, 9999
    removerNaoReferenciados: true,// remove 0150/0190/0200/0400/0450/0460 sem uso
    corrigirCanceladas: true,     // C100 cancelada/denegada/inutilizada: limpa campos e filhos
    corrigirFormatos: true,       // CNPJ/CPF/CEP com pontuação, datas, decimais com ponto
    recalcularC100: false,        // ajusta BC/ICMS/ST/IPI do C100 pela soma dos C190
    recalcularApuracao: false,    // recalcula E110 (ICMS) e M200/M600 (Contribuições)
    ajustarM205: true,            // gera/ajusta M205/M605 para bater com M200/M600 campos 08 e 12
    cstMonofasicoSemCredito: true,// C170 monofásico com CST 50-56, alíquota e crédito zero → CST 70 (não altera valores)
    corrigirCstMonofasico: true,  // idem, quando houve crédito tomado: retira o crédito e recalcula o bloco M
    corrigirCfopSemCredito: true, // CST 50-66 em CFOP que não gera crédito (bonificação etc.) → CST 98 e recalcula o bloco M
    // C170 com CST 50-56 e alíquota zero (não monofásico):
    // 'pendencia' | 'cst70' (sem crédito) | 'aliquotaBasica' (1,65%/7,6%) | 'misto' (uso e consumo → 70, demais → alíquota básica)
    cstCreditoAliquotaZero: 'cst70',
  };

  // ------------------------------------------- EFD-Contribuições: M205/M605
  // Códigos de receita (DARF) mais usados. COD_REC tem 6 posições: código + variação.
  const COD_REC = {
    M200: { '08': ['691201', 'PIS não cumulativo'], '12': ['810902', 'PIS cumulativo'] },
    M600: { '08': ['585601', 'COFINS não cumulativa'], '12': ['217201', 'COFINS cumulativa'] },
  };
  const NOME_CAMPO = { '08': 'VL_CONT_NC_REC (campo 08)', '12': 'VL_CONT_CUM_REC (campo 12)' };

  function conferirM205(recs, op, fx, pe) {
    const inserir = new Map();
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (r.reg !== 'M200' && r.reg !== 'M600') continue;
      const pai = r.reg;
      const filhoReg = pai === 'M200' ? 'M205' : 'M605';
      const pre = pai.slice(0, 2);
      const imp = pai === 'M200' ? 'PIS' : 'COFINS';
      const filhos = [];
      for (let j = i + 1; j < recs.length && recs[j].reg.startsWith(pre) && recs[j].reg !== pai; j++) filhos.push(recs[j]);
      const detalhes = filhos.filter((c) => c.reg === filhoReg);
      detalhes.forEach((c) => { const n = get(c, 2); if (/^\d$/.test(n)) { set(c, 2, '0' + n); fx('Formatação', `${filhoReg}.NUM_CAMPO "${n}" → "0${n}"`, c.line, filhoReg); } });
      // Código de receita do regime errado (ex.: 8109 cumulativo informado no campo 08, não cumulativo)
      const CUMUL = pai === 'M200' ? '8109' : '2172', NCUM = pai === 'M200' ? '6912' : '5856';
      detalhes.forEach((c) => {
        const n = get(c, 2), cod = get(c, 3);
        if (n === '08' && cod.startsWith(CUMUL)) pe('aviso', 'Códigos de receita', `${filhoReg}: código ${cod.slice(0, 4)}-${cod.slice(4)} é do regime cumulativo, mas está no campo 08 (contribuição não cumulativa)`, c.line, filhoReg, `Para o regime não cumulativo o código usual é ${NCUM}-01. Confira o código usado no DARF/DCTFWeb.`);
        if (n === '12' && cod.startsWith(NCUM)) pe('aviso', 'Códigos de receita', `${filhoReg}: código ${cod.slice(0, 4)}-${cod.slice(4)} é do regime não cumulativo, mas está no campo 12 (contribuição cumulativa)`, c.line, filhoReg, `Para o regime cumulativo o código usual é ${CUMUL}. Confira o código usado no DARF/DCTFWeb.`);
      });

      for (const campo of ['08', '12']) {
        const alvo = round2(toNum(get(r, +campo)));
        const doCampo = detalhes.filter((c) => get(c, 2) === campo && !c.del);
        const soma = round2(doCampo.reduce((s, c) => s + toNum(get(c, 4)), 0));
        if (!difere(alvo, soma)) continue;
        const msgPVA = `${imp}: soma dos ${filhoReg} do campo ${campo} = ${fmt(soma)}, mas ${pai}.${NOME_CAMPO[campo]} = ${fmt(alvo)}`;
        if (!op.ajustarM205) {
          pe('erro', `Apuração ${imp}`, msgPVA, r.line, pai, `Informe ${filhoReg} com NUM_CAMPO ${campo}, código de receita do DARF e VL_DEBITO = ${fmt(alvo)}, ou ative "Ajustar M205/M605".`);
          continue;
        }
        if (!doCampo.length) {
          const [codPadrao, desc] = COD_REC[pai][campo];
          const chaveCli = (pai === 'M200' ? 'pis' : 'cofins') + (campo === '08' ? 'NC' : 'Cum');
          const codCli = op.codRec && String(op.codRec[chaveCli] || '').replace(/\D/g, '');
          const cod = codCli && codCli.length === 6 ? codCli : codPadrao;
          const novo = { reg: filhoReg, f: [filhoReg, campo, cod, fmt(alvo)], bloco: 'M', line: null };
          const ancora = detalhes.length ? detalhes[detalhes.length - 1] : r;
          if (!inserir.has(ancora)) inserir.set(ancora, []);
          inserir.get(ancora).push(novo);
          fx('Apuração (M205/M605)', `${filhoReg} incluído: NUM_CAMPO ${campo}, COD_REC ${cod} (${desc}), VL_DEBITO ${fmt(alvo)} — ${msgPVA}`, r.line, filhoReg);
          pe('aviso', 'Códigos de receita', `${filhoReg} gerado com código de receita ${cod.slice(0, 4)}-${cod.slice(4)} (${desc})`, r.line, filhoReg, 'Confirme se é o código que a empresa usa no DARF/DCTFWeb (ex.: instituições financeiras e outras atividades têm códigos próprios).');
        } else if (alvo === 0) {
          doCampo.forEach((c) => (c.del = true));
          fx('Apuração (M205/M605)', `${doCampo.length} ${filhoReg} do campo ${campo} removido(s): ${pai}.${NOME_CAMPO[campo]} é zero`, doCampo[0].line, filhoReg);
        } else if (doCampo.length === 1) {
          const c = doCampo[0];
          fx('Apuração (M205/M605)', `${filhoReg} (NUM_CAMPO ${campo}, COD_REC ${get(c, 3)}): VL_DEBITO ${get(c, 4) || '0'} → ${fmt(alvo)}`, c.line, filhoReg);
          set(c, 4, fmt(alvo));
        } else {
          pe('erro', `Apuração ${imp}`, msgPVA + ` (há ${doCampo.length} ${filhoReg} para esse campo)`, doCampo[0].line, filhoReg, 'Com mais de um código de receita não dá para saber como dividir o valor: ajuste os VL_DEBITO manualmente.');
        }
      }
    }
    if (!inserir.size) return recs;
    const out = [];
    for (const r of recs) {
      out.push(r);
      if (inserir.has(r)) out.push(...inserir.get(r));
    }
    return out;
  }

  // ------------------------------- EFD-Contribuições: crédito em monofásicos
  // Prefixos de NCM sujeitos à incidência monofásica (combustíveis, fármacos,
  // perfumaria/higiene, pneus, bebidas frias, veículos). Lista de referência,
  // não exaustiva (autopeças - Anexos I e II da Lei 10.485/2002 - não incluídas).
  const NCM_MONO = [
    ['27101259', 'combustível'], ['2710125', 'combustível'], ['27101921', 'combustível'], ['27101911', 'combustível'],
    ['27111910', 'combustível'], ['271112', 'combustível'], ['271113', 'combustível'], ['2207', 'combustível (álcool)'], ['38260000', 'combustível (biodiesel)'],
    ['3001', 'farmacêutico'], ['3003', 'farmacêutico'], ['3004', 'farmacêutico'], ['30021', 'farmacêutico'], ['30063', 'farmacêutico'], ['30066', 'farmacêutico'],
    ['3303', 'perfumaria'], ['3304', 'perfumaria/higiene'], ['3305', 'higiene'], ['3307', 'perfumaria/higiene'], ['34011190', 'higiene'], ['34012010', 'higiene'], ['96032100', 'higiene'],
    ['4011', 'pneu'], ['4013', 'câmara de ar'],
    ['2106901', 'bebida'], ['2201', 'bebida'], ['2202', 'bebida'], ['2203', 'bebida'],
    ['8701', 'veículo'], ['8702', 'veículo'], ['8703', 'veículo'], ['8704', 'veículo'], ['8705', 'veículo'], ['8706', 'veículo'], ['8711', 'veículo'],
  ];
  const DESC_MONO = /\b(GASOLINA|DIESEL|ETANOL|QUEROSENE|BIODIESEL|GLP|GAS LIQUEFEITO)\b/;
  const CFOP_REVENDA = new Set(['1102', '2102', '3102', '1113', '2113', '1117', '2117', '1118', '2118', '1121', '2121', '1403', '2403', '1652', '2652']);
  const CST_CREDITO = /^5[0-6]$/;

  // Natureza da base de crédito (NAT_BC_CRED) que o PVA atribui pelo CFOP.
  // Usada para achar o M105/M505 em que a base do item foi somada.
  const NAT_POR_CFOP = {};
  ['1102', '2102', '3102', '1113', '2113', '1117', '2117', '1118', '2118', '1121', '2121', '1403', '2403', '1652', '2652'].forEach((c) => (NAT_POR_CFOP[c] = '01'));
  ['1101', '2101', '3101', '1111', '2111', '1116', '2116', '1120', '2120', '1122', '2122', '1401', '2401', '1651', '2651', '1556', '2556'].forEach((c) => (NAT_POR_CFOP[c] = '02'));
  ['1201', '2201', '1202', '2202', '1410', '2410', '1411', '2411', '1660', '2660', '1661', '2661'].forEach((c) => (NAT_POR_CFOP[c] = '12'));

  // lado = [CST, VL_BC, ALIQ, QUANT_BC, ALIQ_QUANT, VL, nome, campo no C100]
  const LADOS_C170 = [[25, 26, 27, 28, 29, 30, 'PIS', 26], [31, 32, 33, 34, 35, 36, 'COFINS', 27]];

  function novoContexto(recs) {
    const pais = new Map();
    let c100 = null;
    for (const r of recs) { if (r.reg === 'C100') c100 = r; else if (r.reg === 'C170') pais.set(r, c100); }
    return { pais, retirados: [] };
  }

  // Troca o CST, zera base/alíquota/valor e registra o que saiu para ajustar o bloco M.
  function retirarCredito(ctx, r, l, novoCst) {
    const cstAnt = get(r, l[0]);
    const bc = toNum(get(r, l[1]));
    const aliq = toNum(get(r, l[2]));
    const vl = toNum(get(r, l[5]));
    set(r, l[0], novoCst); set(r, l[1], '0,00'); set(r, l[2], '0,0000'); set(r, l[3], ''); set(r, l[4], ''); set(r, l[5], '0,00');
    const pai = ctx.pais.get(r);
    if (pai && vl) set(pai, l[7], fmt(Math.max(0, toNum(get(pai, l[7])) - vl)));
    const nat = NAT_POR_CFOP[get(r, 11)];
    if (bc > 0 && aliq > 0) ctx.retirados.push({ imp: l[6], nat, cst: cstAnt, aliq, bc, vl, line: r.line });
    return vl;
  }

  function conferirMonofasicos(recs, op, fx, pe, ctx) {
    const itens = new Map();
    for (const r of recs) if (r.reg === '0200') itens.set(get(r, 2), { ncm: get(r, 8), desc: get(r, 3) });
    for (const r of recs) {
      if (r.reg !== 'C170') continue;
      const cfop = get(r, 11);
      if (!CFOP_REVENDA.has(cfop)) continue;
      const cstP = get(r, 25), cstC = get(r, 31);
      if (!CST_CREDITO.test(cstP) && !CST_CREDITO.test(cstC)) continue;
      const it = itens.get(get(r, 3)) || { ncm: '', desc: get(r, 4) };
      const desc = (it.desc || get(r, 4) || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      let motivo = null;
      const hit = it.ncm && NCM_MONO.find(([p]) => it.ncm.startsWith(p));
      if (hit) motivo = `NCM ${it.ncm} — ${hit[1]}`;
      else if (!it.ncm && DESC_MONO.test(desc)) motivo = `descrição "${it.desc || get(r, 4)}"`;
      if (!motivo) continue;

      const rotulo = `C170 item ${get(r, 2)} (${get(r, 3)} ${it.desc || get(r, 4)})`;
      // lado = [CST, VL_BC, ALIQ, QUANT_BC, ALIQ_QUANT, VL, nome]
      const comCst = LADOS_C170.filter((l) => CST_CREDITO.test(get(r, l[0])));
      const semCredito = comCst.filter((l) => toNum(get(r, l[2])) === 0 && toNum(get(r, l[4])) === 0 && toNum(get(r, l[5])) === 0);
      const comCredito = comCst.filter((l) => !semCredito.includes(l));
      const zerar = (l) => retirarCredito(ctx, r, l, '70');

      // 1) CST de crédito com alíquota zero e nenhum crédito: troca segura (não muda valores)
      if (semCredito.length) {
        if (op.cstMonofasicoSemCredito) {
          const antes = semCredito.map((l) => `${l[6]} ${get(r, l[0])}`).join(', ');
          semCredito.forEach(zerar);
          fx('CST monofásico', `${rotulo}: ${antes} → CST 70 (revenda de monofásico, sem crédito tomado — nenhum valor de imposto alterado)`, r.line, 'C170');
        } else {
          pe('aviso', 'CST monofásico', `${rotulo}: CST ${semCredito.map((l) => `${l[6]} ${get(r, l[0])}`).join(', ')} com alíquota zero em revenda de produto monofásico — ${motivo}`, r.line, 'C170',
            'Use CST 70 (aquisição sem direito a crédito). Com CST 50 e alíquota zero o PVA exige um M100/M500 de alíquota zero.');
        }
      }
      // 2) Crédito efetivamente tomado em produto monofásico: decisão do contribuinte
      if (comCredito.length) {
        const credito = comCredito.reduce((s, l) => s + toNum(get(r, l[5])), 0);
        const csts = comCredito.map((l) => `${l[6]} ${get(r, l[0])}`).join(' / ');
        if (op.corrigirCstMonofasico) {
          comCredito.forEach(zerar);
          fx('CST monofásico', `${rotulo}: ${csts} → CST 70 (revenda de monofásico, sem direito a crédito); crédito de ${fmt(credito)} retirado do documento — bloco M recalculado`, r.line, 'C170');
        } else {
          pe('aviso', 'CST monofásico', `${rotulo}: CST ${csts} (com direito a crédito) em aquisição para revenda (CFOP ${cfop}) de produto monofásico — ${motivo}. Crédito tomado: ${fmt(credito)}`, r.line, 'C170',
            'Revenda de produto monofásico não gera crédito: o CST correto é 70 (aquisição sem direito a crédito). Ative "CST de monofásicos com crédito" para corrigir e recalcular o bloco M.');
        }
      }
    }
  }

  // ------- EFD-Contribuições: CST de crédito (50-56) com alíquota zero
  const CFOP_USO_CONSUMO = new Set(['1556', '2556', '3556', '1407', '2407']);
  const ALIQ_BASICA = { PIS: 1.65, COFINS: 7.6 };
  function tratarAliquotaZero(recs, op, fx, pe, ctx) {
    const modo = op.cstCreditoAliquotaZero || 'cst70';
    if (modo === 'pendencia') return;
    const LADOS = [[25, 26, 27, 28, 29, 30, 'PIS', 26], [31, 32, 33, 34, 35, 36, 'COFINS', 27]];
    let c100 = null;
    const itens70 = new Set(), itensCred = new Set();
    const credito = { PIS: 0, COFINS: 0 };
    for (const r of recs) {
      if (r.reg === 'C100') { c100 = r; continue; }
      if (r.reg !== 'C170') continue;
      const cfop = get(r, 11);
      const acao = modo === 'misto' ? (CFOP_USO_CONSUMO.has(cfop) ? 'cst70' : 'aliquotaBasica') : modo;
      const rotulo = `C170 item ${get(r, 2)} (${get(r, 3)} ${get(r, 4)}) CFOP ${cfop}`;
      for (const l of LADOS) {
        const cst = get(r, l[0]);
        if (!/^5[0-6]$/.test(cst)) continue;
        if (toNum(get(r, l[2])) !== 0 || toNum(get(r, l[4])) !== 0 || toNum(get(r, l[5])) !== 0) continue;
        if (acao === 'cst70') {
          retirarCredito(ctx, r, l, '70');
          fx('CST crédito alíquota zero', `${rotulo}: ${l[6]} CST ${cst} com alíquota zero → CST 70 (sem direito a crédito)`, r.line, 'C170');
          itens70.add(r);
        } else {
          let bc = toNum(get(r, l[1]));
          if (bc === 0) bc = round2(toNum(get(r, 7)) - toNum(get(r, 8)));
          const aliq = ALIQ_BASICA[l[6]];
          const vl = round2((bc * aliq) / 100);
          set(r, l[1], fmt(bc)); set(r, l[2], aliq.toFixed(4).replace('.', ',')); set(r, l[3], ''); set(r, l[4], ''); set(r, l[5], fmt(vl));
          if (c100) set(c100, l[7], fmt(toNum(get(c100, l[7])) + vl));
          credito[l[6]] += vl;
          fx('CST crédito alíquota zero', `${rotulo}: ${l[6]} alíquota 0 → ${aliq.toFixed(2).replace('.', ',')}% sobre ${fmt(bc)} = crédito ${fmt(vl)}`, r.line, 'C170');
          itensCred.add(r);
        }
      }
    }
    const tot = round2(credito.PIS + credito.COFINS);
    const qtdCred = itensCred.size, qtd70 = itens70.size;
    if (qtdCred) pe('aviso', 'Refazer apuração', `Crédito incluído em ${qtdCred} item(ns) de C170: PIS ${fmt(credito.PIS)} + COFINS ${fmt(credito.COFINS)} = ${fmt(tot)}. O bloco M ainda não reflete esse crédito.`, null, 'M100',
      'Importe o arquivo no PVA e use "Apuração > Gerar Apuração" para refazer M100/M105, M500/M505, M200/M600 e M205/M605. Depois valide.');
    if (qtd70) pe('aviso', 'CST crédito alíquota zero', `${qtd70} item(ns) de C170 com CST de crédito e alíquota zero passaram a CST 70 (sem crédito).`, null, 'C170', 'Nenhum valor mudou. Confirme que esses itens realmente não dão direito a crédito.');
  }

  // ---- EFD-Contribuições: CST de crédito com CFOP que não gera crédito
  // Entradas sem custo de aquisição ou que não são compras (bonificação, brinde,
  // amostra, demonstração, conserto, comodato, vasilhame, retornos de remessa).
  const CFOP_SEM_CREDITO = {
    '910': 'bonificação, doação ou brinde', '911': 'amostra grátis', '912': 'demonstração', '913': 'retorno de demonstração',
    '914': 'retorno de exposição/feira', '915': 'remessa para conserto', '916': 'retorno de conserto', '920': 'vasilhame/sacaria',
    '921': 'retorno de vasilhame/sacaria', '904': 'retorno de venda fora do estabelecimento', '906': 'retorno de depósito',
    '907': 'retorno simbólico de depósito', '908': 'comodato', '909': 'retorno de comodato',
  };
  function conferirCfopCredito(recs, op, fx, pe, ctx) {
    for (const r of recs) {
      if (r.reg !== 'C170') continue;
      const cfop = get(r, 11);
      if (!/^[123]/.test(cfop)) continue;
      const desc = CFOP_SEM_CREDITO[cfop.slice(1)];
      if (!desc) continue;
      const lados = LADOS_C170.filter((l) => CST_CRED_TODOS.test(get(r, l[0])));
      if (!lados.length) continue;
      const cred = lados.reduce((s, l) => s + toNum(get(r, l[5])), 0);
      if (op.corrigirCfopSemCredito) {
        const csts = lados.map((l) => `${l[6]} ${get(r, l[0])}`).join(' / ');
        lados.forEach((l) => retirarCredito(ctx, r, l, '98'));
        fx('CFOP sem crédito', `C170 item ${get(r, 2)} (${get(r, 3)} ${get(r, 4)}) CFOP ${cfop} (${desc}): ${csts} → CST 98 (outras operações de entrada)` + (cred > 0 ? `; crédito de ${fmt(cred)} retirado do documento` : ''), r.line, 'C170');
        continue;
      }
      pe('aviso', 'CFOP sem crédito', `C170 item ${get(r, 2)} (${get(r, 3)} ${get(r, 4)}): CST ${lados.map((l) => `${l[2]} ${get(r, l[0])}`).join(' / ')} com direito a crédito, mas CFOP ${cfop} (${desc}) não gera crédito` + (cred > 0 ? `. Crédito tomado: ${fmt(cred)}` : ''), r.line, 'C170',
        'O CST correto é 98 (outras operações de entrada). Ative "CFOP sem direito a crédito" para corrigir e recalcular o bloco M.');
    }
  }

  // ------ EFD-Contribuições: tira do bloco M os créditos retirados dos C170
  // M105/M505 (base por natureza/CST) → M100/M500 (crédito) → M200/M600 (contribuição a recolher).
  function recalcularBlocoM(recs, ctx, fx, pe) {
    if (!ctx.retirados.length) return { recolher: { PIS: 0, COFINS: 0 }, saldo: { PIS: 0, COFINS: 0 } };
    const impacto = { recolher: { PIS: 0, COFINS: 0 }, saldo: { PIS: 0, COFINS: 0 } };
    const CFG = { PIS: ['M100', 'M105', 'M200'], COFINS: ['M500', 'M505', 'M600'] };
    for (const imp of ['PIS', 'COFINS']) {
      const [regCred, regBase, regApur] = CFG[imp];
      const retirados = ctx.retirados.filter((x) => x.imp === imp);
      if (!retirados.length) continue;
      let mudouDesconto = false;
      for (let i = 0; i < recs.length; i++) {
        const m = recs[i];
        if (m.reg !== regCred) continue;
        const aliq = toNum(get(m, 5));
        const doM = retirados.filter((x) => Math.abs(x.aliq - aliq) < 0.00001 && !x.usado);
        if (!doM.length) continue;
        const bases = [];
        for (let j = i + 1; j < recs.length && /^M[15](05|10|15)$/.test(recs[j].reg); j++) if (recs[j].reg === regBase) bases.push(recs[j]);
        let tirado = 0;
        for (const x of doM) {
          const b = bases.find((y) => get(y, 2) === x.nat && get(y, 3) === x.cst && !y.del);
          if (!x.nat || !b) continue; // a base desse item não estava no bloco M (ex.: o ERP já tinha excluído)
          for (const k of [4, 6, 7]) if (get(b, k) !== '') set(b, k, fmt(Math.max(0, toNum(get(b, k)) - x.bc)));
          if (toNum(get(b, 4)) === 0 && toNum(get(b, 7)) === 0) b.del = true;
          tirado += x.bc;
          x.usado = true;
        }
        if (!tirado) continue;
        const antes = { bc: get(m, 4), cred: get(m, 8), desc: get(m, 14), sld: get(m, 15) };
        const bc = round2(toNum(get(m, 4)) - tirado);
        const cred = round2((bc * aliq) / 100);
        const disp = round2(cred + toNum(get(m, 9)) - toNum(get(m, 10)) - toNum(get(m, 11)));
        let desc = toNum(get(m, 14));
        if (get(m, 13) === '0' || desc > disp) { if (round2(desc) !== round2(get(m, 13) === '0' ? disp : Math.min(desc, disp))) mudouDesconto = true; desc = get(m, 13) === '0' ? disp : Math.min(desc, disp); }
        set(m, 4, fmt(bc)); set(m, 8, fmt(cred)); set(m, 12, fmt(disp)); set(m, 14, fmt(desc)); set(m, 15, fmt(disp - desc));
        impacto.saldo[imp] += round2(toNum(antes.sld) - (disp - desc));
        fx('Bloco M recalculado', `${regCred} (alíquota ${String(get(m, 5))}%): base ${antes.bc} → ${fmt(bc)}; crédito ${antes.cred} → ${fmt(cred)}; descontado ${antes.desc || '0'} → ${fmt(desc)}; saldo ${antes.sld || '0'} → ${fmt(disp - desc)}`, m.line, regCred);
        if (bc === 0) { m.del = true; bases.forEach((b) => (b.del = true)); }
      }
      // M200/M600: crédito descontado e contribuição a recolher
      if (mudouDesconto) {
        const ap = recs.find((r) => r.reg === regApur);
        if (ap) {
          const v = (k) => toNum(get(ap, k));
          const totDesc = round2(recs.filter((r) => r.reg === regCred && !r.del && /^1/.test(get(r, 2))).reduce((s, r) => s + toNum(get(r, 14)), 0));
          const antes13 = v(13);
          set(ap, 3, fmt(totDesc));
          set(ap, 5, fmt(v(2) - v(3) - v(4)));
          set(ap, 8, fmt(v(5) - v(6) - v(7)));
          set(ap, 13, fmt(v(8) + v(12)));
          impacto.recolher[imp] = round2(v(13) - antes13);
          fx('Bloco M recalculado', `${regApur}: crédito descontado → ${fmt(totDesc)}; contribuição a recolher ${fmt(antes13)} → ${get(ap, 13)}`, ap.line, regApur);
        }
      }
      const naoAchados = retirados.filter((x) => !x.usado && x.nat);
      if (naoAchados.length && recs.some((r) => r.reg === regBase))
        pe('aviso', 'Bloco M', `${naoAchados.length} lançamento(s) de ${imp} retirado(s) não foram encontrados no ${regBase} (NAT_BC_CRED/CST/alíquota) — confira a apuração`, naoAchados[0].line, regBase, 'Se o PVA acusar diferença entre documentos e bloco M, use "Apuração > Gerar Apuração".');
    }
    if (recs.some((r) => /^1[15]00$/.test(r.reg))) pe('aviso', 'Bloco M', 'O arquivo tem controle de créditos (1100/1500): confira se o saldo de crédito a transportar continua correto', null, '1100');
    return impacto;
  }

  // --------------- EFD-Contribuições: M100/M500 para cada alíquota de crédito
  // Regra do PVA: para cada tipo de crédito e alíquota informados nos documentos
  // com CST 50 a 66 deve existir um M100 (PIS) / M500 (COFINS).
  const CST_CRED_TODOS = /^(5[0-6]|6[0-6])$/;
  function conferirM100(recs, pe) {
    const IMPOSTOS = [
      { reg: 'M100', nome: 'PIS', cst: 25, bc: 26, aliq: 27, aliqQ: 29 },
      { reg: 'M500', nome: 'COFINS', cst: 31, bc: 32, aliq: 33, aliqQ: 35 },
    ];
    const chave = (a, q) => (toNum(q) > 0 ? `R$ ${toNum(q).toFixed(4).replace('.', ',')}/un` : `${toNum(a).toFixed(4).replace('.', ',')}%`);
    const m001 = recs.find((r) => r.reg === 'M001');
    for (const t of IMPOSTOS) {
      const existentes = new Set(recs.filter((r) => r.reg === t.reg).map((r) => chave(get(r, 5), get(r, 7))));
      const faltando = new Map();
      for (const r of recs) {
        if (r.reg !== 'C170' || !CST_CRED_TODOS.test(get(r, t.cst))) continue;
        const k = chave(get(r, t.aliq), get(r, t.aliqQ));
        if (existentes.has(k)) continue;
        if (!faltando.has(k)) faltando.set(k, { linhas: [], csts: new Set(), zero: k === '0,0000%' });
        const f = faltando.get(k);
        f.linhas.push(r.line);
        f.csts.add(get(r, t.cst));
      }
      for (const [k, f] of faltando) {
        const ex = f.linhas.slice(0, 5).map((l) => (l ? `linha ${l}` : '—')).join(', ') + (f.linhas.length > 5 ? '…' : '');
        pe('erro', `Crédito ${t.nome} (${t.reg})`, `Não existe ${t.reg} para a alíquota ${k} usada em ${f.linhas.length} C170 com CST ${[...f.csts].join('/')} (${ex})`, f.linhas[0] || (m001 && m001.line), t.reg,
          f.zero
            ? `CST de crédito (50–66) com alíquota zero: se o item não dá direito a crédito, troque para CST 70 (sem crédito) ou 73 (alíquota zero); se dá, informe a alíquota correta (ex.: ${t.nome === 'PIS' ? '1,65' : '7,6'}%) e o valor do crédito. Depois use "Apuração > Gerar Apuração" no PVA.`
            : 'Os créditos dos documentos não foram levados ao bloco M. Use "Apuração > Gerar Apuração" no PVA para criar os M100/M105 e M500/M505.');
      }
    }
  }

  // ---------------------------------------------------------------- utilidades
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const toNum = (s) => {
    if (!s) return 0;
    const n = parseFloat(String(s).replace(',', '.'));
    return isNaN(n) ? 0 : n;
  };
  const fmt = (n) => round2(n).toFixed(2).replace('.', ',');
  const difere = (a, b) => Math.abs(round2(a) - round2(b)) > 0.009;
  const get = (r, i) => (r.f[i - 1] === undefined ? '' : r.f[i - 1]);
  const set = (r, i, v) => {
    while (r.f.length < i) r.f.push('');
    r.f[i - 1] = v;
  };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

  function mkLog() {
    const items = [];
    const counts = {};
    return {
      items,
      counts,
      add(o) {
        counts[o.cat] = (counts[o.cat] || 0) + 1;
        if (counts[o.cat] <= MAX_LOG_POR_CATEGORIA) items.push(o);
      },
      total() {
        return Object.values(counts).reduce((a, b) => a + b, 0);
      },
    };
  }

  // ------------------------------------------------------------- validadores
  function cpfValido(c) {
    if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
    const calc = (len) => {
      let s = 0;
      for (let i = 0; i < len; i++) s += +c[i] * (len + 1 - i);
      const r = (s * 10) % 11;
      return r === 10 ? 0 : r;
    };
    return calc(9) === +c[9] && calc(10) === +c[10];
  }

  // Aceita CNPJ numérico e o novo CNPJ alfanumérico (IN RFB 2.229/2024).
  function cnpjValido(c) {
    if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false;
    const val = (ch) => ch.charCodeAt(0) - 48;
    const calc = (base, ws) => {
      let s = 0;
      for (let i = 0; i < base.length; i++) s += val(base[i]) * ws[i];
      const r = s % 11;
      return r < 2 ? 0 : 11 - r;
    };
    const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const d1 = calc(c.slice(0, 12), w1);
    const d2 = calc(c.slice(0, 12) + d1, w2);
    return c.slice(12) === `${d1}${d2}`;
  }

  function chaveDV(c43) {
    let s = 0;
    let w = 2;
    for (let i = c43.length - 1; i >= 0; i--) {
      s += (c43.charCodeAt(i) - 48) * w;
      w = w === 9 ? 2 : w + 1;
    }
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  }

  function dataValida(d) {
    if (!/^\d{8}$/.test(d)) return false;
    const dd = +d.slice(0, 2), mm = +d.slice(2, 4), aa = +d.slice(4);
    if (aa < 1900 || aa > 2100 || mm < 1 || mm > 12 || dd < 1) return false;
    return dd <= new Date(aa, mm, 0).getDate();
  }
  const dataKey = (d) => (dataValida(d) ? d.slice(4) + d.slice(2, 4) + d.slice(0, 2) : null);
  const dataBR = (d) => (d && d.length === 8 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d);

  function corrigirData(v) {
    let m;
    if ((m = v.match(/^(\d{2})[\/\-.](\d{2})[\/\-.](\d{4})$/))) return m[1] + m[2] + m[3];
    if ((m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return m[3] + m[2] + m[1];
    return v;
  }

  // Retorna {v, mudou} ou {ambiguo} / {invalido}
  function corrigirNumero(v) {
    let s = v.replace(/\s|R\$/g, '');
    if (/^-?\d+(,\d+)?$/.test(s)) return { v: s, mudou: s !== v };
    const temPonto = s.includes('.');
    const temVirg = s.includes(',');
    if (temPonto && temVirg) {
      const ult = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
      s = s.slice(0, ult).replace(/[.,]/g, '') + ',' + s.slice(ult + 1);
    } else if (temPonto) {
      const p = s.split('.');
      if (p.length === 2 && p[1].length !== 3) s = p[0] + ',' + p[1];
      else if (p.length > 2 && p.slice(1).every((x) => x.length === 3)) s = p.join('');
      else return { ambiguo: true, v };
    } else if (temVirg) {
      return { invalido: true, v }; // várias vírgulas
    }
    if (/^-?\d+(,\d+)?$/.test(s)) return { v: s, mudou: true };
    return { invalido: true, v };
  }

  // ------------------------------------------------------ mapas de leiaute
  // kind:NomeDoCampo   (índice 1 = REG)
  function nums(idxs, nomes) {
    const o = {};
    idxs.forEach((i) => (o[i] = 'num:' + (nomes && nomes[i] ? nomes[i] : 'campo ' + i)));
    return o;
  }
  const N_C100 = { 12: 'VL_DOC', 14: 'VL_DESC', 15: 'VL_ABAT_NT', 16: 'VL_MERC', 18: 'VL_FRT', 19: 'VL_SEG', 20: 'VL_OUT_DA', 21: 'VL_BC_ICMS', 22: 'VL_ICMS', 23: 'VL_BC_ICMS_ST', 24: 'VL_ICMS_ST', 25: 'VL_IPI', 26: 'VL_PIS', 27: 'VL_COFINS', 28: 'VL_PIS_ST', 29: 'VL_COFINS_ST' };
  const N_C190 = { 4: 'ALIQ_ICMS', 5: 'VL_OPR', 6: 'VL_BC_ICMS', 7: 'VL_ICMS', 8: 'VL_BC_ICMS_ST', 9: 'VL_ICMS_ST', 10: 'VL_RED_BC', 11: 'VL_IPI' };
  const N_C170 = { 5: 'QTD', 7: 'VL_ITEM', 8: 'VL_DESC', 13: 'VL_BC_ICMS', 14: 'ALIQ_ICMS', 15: 'VL_ICMS', 16: 'VL_BC_ICMS_ST', 17: 'ALIQ_ST', 18: 'VL_ICMS_ST', 22: 'VL_BC_IPI', 23: 'ALIQ_IPI', 24: 'VL_IPI' };
  const N_E110 = { 2: 'VL_TOT_DEBITOS', 3: 'VL_AJ_DEBITOS', 4: 'VL_TOT_AJ_DEBITOS', 5: 'VL_ESTORNOS_CRED', 6: 'VL_TOT_CREDITOS', 7: 'VL_AJ_CREDITOS', 8: 'VL_TOT_AJ_CREDITOS', 9: 'VL_ESTORNOS_DEB', 10: 'VL_SLD_CREDOR_ANT', 11: 'VL_SLD_APURADO', 12: 'VL_TOT_DED', 13: 'VL_ICMS_RECOLHER', 14: 'VL_SLD_CREDOR_TRANSPORTAR', 15: 'DEB_ESP' };
  const N_M200 = { 2: 'VL_TOT_CONT_NC_PER', 3: 'VL_TOT_CRED_DESC', 4: 'VL_TOT_CRED_DESC_ANT', 5: 'VL_TOT_CONT_NC_DEV', 6: 'VL_RET_NC', 7: 'VL_OUTR_DED_NC', 8: 'VL_CONT_NC_REC', 9: 'VL_TOT_CONT_CUM_PER', 10: 'VL_RET_CUM', 11: 'VL_OUTR_DED_CUM', 12: 'VL_CONT_CUM_REC', 13: 'VL_TOT_CONT_REC' };

  const FMT = {
    ICMS: {
      '0000': { 4: 'date:DT_INI', 5: 'date:DT_FIN', 7: 'cnpj:CNPJ', 8: 'cpf:CPF', 10: 'ie:IE', 11: 'digits:COD_MUN' },
      '0005': { 3: 'digits:CEP', 8: 'digits:FONE', 9: 'digits:FAX' },
      '0100': { 3: 'cpf:CPF', 5: 'cnpj:CNPJ', 6: 'digits:CEP', 11: 'digits:FONE', 12: 'digits:FAX', 14: 'digits:COD_MUN' },
      '0150': { 5: 'cnpj:CNPJ', 6: 'cpf:CPF', 7: 'ie:IE', 8: 'digits:COD_MUN' },
      '0200': { 8: 'digits:COD_NCM' },
      C100: Object.assign({ 9: 'chave:CHV_NFE', 10: 'date:DT_DOC', 11: 'date:DT_E_S' }, nums(Object.keys(N_C100).map(Number), N_C100)),
      C170: nums(Object.keys(N_C170).map(Number), N_C170),
      C190: nums(Object.keys(N_C190).map(Number), N_C190),
      C500: { 11: 'date:DT_DOC', 12: 'date:DT_E_S' },
      D100: { 10: 'chave:CHV_CTE', 11: 'date:DT_DOC', 12: 'date:DT_A_P' },
      D190: nums([4, 5, 6, 7, 8], { 4: 'ALIQ_ICMS', 5: 'VL_OPR', 6: 'VL_BC_ICMS', 7: 'VL_ICMS', 8: 'VL_RED_BC' }),
      E100: { 2: 'date:DT_INI', 3: 'date:DT_FIN' },
      E110: nums(range(2, 15), N_E110),
    },
    CONTRIB: {
      '0000': { 6: 'date:DT_INI', 7: 'date:DT_FIN', 9: 'cnpj:CNPJ', 11: 'digits:COD_MUN' },
      '0100': { 3: 'cpf:CPF', 5: 'cnpj:CNPJ', 6: 'digits:CEP', 11: 'digits:FONE', 12: 'digits:FAX', 14: 'digits:COD_MUN' },
      '0140': { 4: 'cnpj:CNPJ', 6: 'ie:IE', 7: 'digits:COD_MUN' },
      '0150': { 5: 'cnpj:CNPJ', 6: 'cpf:CPF', 7: 'ie:IE', 8: 'digits:COD_MUN' },
      '0200': { 8: 'digits:COD_NCM' },
      C100: Object.assign({ 9: 'chave:CHV_NFE', 10: 'date:DT_DOC', 11: 'date:DT_E_S' }, nums(Object.keys(N_C100).map(Number), N_C100)),
      D100: { 10: 'chave:CHV_CTE', 11: 'date:DT_DOC', 12: 'date:DT_A_P' },
      M200: nums(range(2, 13), N_M200),
      M600: nums(range(2, 13), N_M200),
    },
  };

  const QTD_CAMPOS = {
    ICMS: { '0000': 15, '0150': 13, '0190': 3, '0200': 13, C100: 29, C190: 12, E110: 15 },
    CONTRIB: { '0000': 14, '0150': 13, '0190': 3, C100: 29, M200: 13, M600: 13 },
  };

  // ------------------------------------------------------------ decodificação
  function decodificar(bytes, fx) {
    let i0 = 0;
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      i0 = 3;
      fx('Codificação', 'Marca BOM (UTF-8) no início do arquivo removida');
    }
    const b = bytes.subarray(i0);
    // Só os bytes até o 9999 interessam (depois vem a assinatura binária).
    let alto = false;
    for (let i = 0; i < b.length; i++) if (b[i] > 127) { alto = true; break; }
    if (alto && typeof TextDecoder !== 'undefined') {
      try {
        const s = new TextDecoder('utf-8', { fatal: true }).decode(b);
        fx('Codificação', 'Arquivo estava em UTF-8; convertido para ISO-8859-1 (codificação exigida pelo SPED)');
        return paraLatin1(s, fx);
      } catch (e) { /* não é UTF-8 válido: segue como Latin-1 */ }
    }
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH));
    return s;
  }

  const SUBST = { '‘': "'", '’': "'", '‚': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '€': 'EUR', ' ': ' ' };
  function paraLatin1(s, fx) {
    let trocas = 0;
    const out = s.replace(/[^\u0000-ÿ]/g, (ch) => {
      trocas++;
      if (SUBST[ch]) return SUBST[ch];
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      return /^[\u0000-ÿ]+$/.test(base) ? base : ' ';
    });
    if (trocas) fx('Codificação', `${trocas} caractere(s) sem equivalente em ISO-8859-1 substituído(s)`);
    return out;
  }

  function codificarLatin1(s) {
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      u[i] = c < 256 ? c : 63;
    }
    return u;
  }

  // ----------------------------------------------------------------- leitura
  const C1 = { 0x91: "'", 0x92: "'", 0x93: '"', 0x94: '"', 0x96: '-', 0x97: '-', 0x85: '...', 0xa0: ' ' };
  const RE_INICIO_REG = /^\s*\|?[0-9A-Za-z]\d{3}\|/;

  function lerRegistros(texto, fx, pe) {
    const brutas = texto.split(/\r\n|\n|\r/);
    // 1ª passada: junta linhas quebradas no meio de um campo e corta após o 9999
    const linhas = [];
    let apos9999 = 0;
    let fim = false;
    for (let i = 0; i < brutas.length; i++) {
      const s = brutas[i];
      if (fim) { if (s.trim()) apos9999++; continue; }
      const ult = linhas[linhas.length - 1];
      if (ult && s.trim() && !RE_INICIO_REG.test(s) && !ult.s.trimEnd().endsWith('|')) {
        ult.s = ult.s.trimEnd() + ' ' + s.trim();
        fx('Linhas quebradas', `Linha ${i + 1} era continuação de um texto da linha ${ult.ln} e foi unida a ela`, ult.ln);
        continue;
      }
      linhas.push({ s, ln: i + 1, ultima: i === brutas.length - 1 });
      if (/^\s*\|?9999\|/.test(s)) fim = true;
    }
    if (apos9999) fx('Assinatura', `${apos9999} linha(s) após o registro 9999 removida(s) (assinatura digital). Assine novamente o arquivo no PVA antes de transmitir.`);

    const recs = [];
    let blocoAnt = '0';
    for (const { s, ln, ultima } of linhas) {
      if (!s.trim()) {
        if (!ultima) fx('Linhas em branco', 'Linha em branco removida', ln);
        continue;
      }
      let c = s.replace(/[\x00-\x1F\x7F-\x9F]/g, (ch) => C1[ch.charCodeAt(0)] || ' ');
      if (c !== s) fx('Caracteres inválidos', 'Caracteres de controle/tabulação substituídos por espaço', ln);
      let t = c.trim();
      if (!t.startsWith('|')) { t = '|' + t; fx('Delimitadores', 'Faltava o "|" no início da linha — incluído', ln); }
      if (!t.endsWith('|') || t.length === 1) { t = t + '|'; fx('Delimitadores', 'Faltava o "|" no final da linha — incluído', ln); }
      const f = t.slice(1, -1).split('|');
      let mudou = false;
      for (let k = 0; k < f.length; k++) {
        const w = f[k].trim();
        if (w !== f[k]) { f[k] = w; mudou = true; }
      }
      const reg = f[0].toUpperCase();
      if (mudou) fx('Espaços', 'Espaços no início/fim de campos removidos', ln, reg);
      if (reg !== f[0]) { f[0] = reg; fx('Formatação', 'Código do registro convertido para maiúsculas', ln, reg); }
      let bloco;
      if (/^[0-9A-Z]\d{3}$/.test(reg)) { bloco = reg[0]; blocoAnt = bloco; }
      else {
        bloco = blocoAnt;
        pe('erro', 'Estrutura', `Código de registro inválido: "${reg.slice(0, 20)}"`, ln, reg, 'Verifique se a linha foi quebrada ou se existe "|" dentro de algum texto.');
      }
      recs.push({ reg, f, line: ln, bloco });
    }
    return recs;
  }

  function detectarTipo(recs, r0) {
    const blocos = new Set(recs.map((r) => r.bloco));
    if (['M', 'A', 'F', 'P', 'I'].some((b) => blocos.has(b))) return 'CONTRIB';
    if (['E', 'G', 'H', 'K', 'B'].some((b) => blocos.has(b))) return 'ICMS';
    if (r0 && r0.f.length === 14) return 'CONTRIB';
    return 'ICMS';
  }

  // --------------------------------------------------------------- principal
  function processar(bytes, opcoes) {
    const op = Object.assign({}, OPCOES_PADRAO, opcoes || {});
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    const correcoes = mkLog();
    const pendencias = mkLog();
    const fx = (cat, msg, line, reg) => correcoes.add({ cat, msg, line: line || null, reg: reg || null });
    const pe = (nivel, cat, msg, line, reg, dica) => pendencias.add({ nivel, cat, msg, line: line || null, reg: reg || null, dica: dica || '' });

    const texto = decodificar(bytes, fx);
    let recs = lerRegistros(texto, fx, pe);
    const linhasOriginais = texto.split(/\r\n|\n|\r/).length;

    const r0 = recs.find((r) => r.reg === '0000');
    if (!r0) {
      pe('erro', 'Estrutura', 'Registro 0000 (abertura do arquivo) não encontrado. Não é possível identificar a escrituração.', null, '0000');
      return resultado(null, recs, correcoes, pendencias, { linhasOriginais });
    }
    if (recs[0] !== r0) pe('aviso', 'Estrutura', 'O registro 0000 não estava na primeira linha — foi movido para o início.', r0.line, '0000');

    const tipo = detectarTipo(recs, r0);
    const T = TIPOS[tipo];
    const fmtMap = FMT[tipo];

    // ---- formatos de campos
    for (const r of recs) {
      const m = fmtMap[r.reg];
      if (!m) continue;
      for (const k in m) {
        const idx = +k;
        const [kind, nome] = m[k].split(':');
        const v = get(r, idx);
        if (v === '') continue;
        let nv = v;
        if (kind === 'digits') nv = v.replace(/\D/g, '');
        else if (kind === 'cpf') nv = v.replace(/\D/g, '');
        else if (kind === 'cnpj' || kind === 'chave') nv = v.replace(/[.\-\/\s]/g, '').toUpperCase();
        else if (kind === 'ie') nv = /^ISENT[OA]$/i.test(v) ? '' : v.replace(/[.\-\/\s]/g, '').toUpperCase();
        else if (kind === 'date') nv = corrigirData(v);
        else if (kind === 'num') {
          const res = corrigirNumero(v);
          if (res.ambiguo) { pe('erro', 'Valores', `${r.reg}.${nome} = "${v}": separador decimal ambíguo`, r.line, r.reg, 'No SPED o separador decimal é a vírgula e não há separador de milhar. Ex.: 1234,56'); continue; }
          if (res.invalido) { pe('erro', 'Valores', `${r.reg}.${nome} = "${v}": valor numérico inválido`, r.line, r.reg, 'Use apenas dígitos e vírgula decimal. Ex.: 1234,56'); continue; }
          nv = res.v;
        }
        if (nv !== v) {
          if (op.corrigirFormatos) {
            set(r, idx, nv);
            fx('Formatação', `${r.reg}.${nome}: "${v}" → "${nv}"`, r.line, r.reg);
          } else {
            pe('erro', 'Formatação', `${r.reg}.${nome}: "${v}" fora do formato (esperado "${nv}")`, r.line, r.reg);
          }
        }
        // validações pós-formato
        const fv = get(r, idx);
        if (kind === 'cnpj' && fv && !cnpjValido(fv)) pe('erro', 'Cadastro', `${r.reg}.${nome} inválido: ${fv} (dígito verificador não confere)`, r.line, r.reg, 'Corrija o CNPJ no cadastro de origem (ERP).');
        if (kind === 'cpf' && fv && !cpfValido(fv)) pe('erro', 'Cadastro', `${r.reg}.${nome} inválido: ${fv} (dígito verificador não confere)`, r.line, r.reg, 'Corrija o CPF no cadastro de origem (ERP).');
        if (kind === 'date' && fv && !dataValida(fv)) pe('erro', 'Datas', `${r.reg}.${nome} com data inválida: "${fv}"`, r.line, r.reg, 'Formato exigido: ddmmaaaa (ex.: 31012026).');
        if (kind === 'digits' && nome === 'COD_MUN' && fv && fv.length !== 7) pe('erro', 'Cadastro', `${r.reg}.COD_MUN "${fv}" deve ter 7 dígitos (código IBGE)`, r.line, r.reg);
        if (kind === 'digits' && nome === 'COD_NCM' && fv && fv.length !== 8) pe('aviso', 'Cadastro', `${r.reg}.COD_NCM "${fv}" deveria ter 8 dígitos`, r.line, r.reg);
      }
    }

    // ---- identificação
    const iDt = tipo === 'ICMS' ? [4, 5] : [6, 7];
    const info = {
      tipo,
      tipoNome: T.nome,
      layout: get(r0, 2),
      nome: get(r0, tipo === 'ICMS' ? 6 : 8),
      cnpj: get(r0, tipo === 'ICMS' ? 7 : 9) || get(r0, tipo === 'ICMS' ? 8 : 0),
      uf: get(r0, tipo === 'ICMS' ? 9 : 10),
      dtIni: get(r0, iDt[0]),
      dtFin: get(r0, iDt[1]),
      linhasOriginais,
    };
    info.periodo = `${dataBR(info.dtIni)} a ${dataBR(info.dtFin)}`;
    const kIni = dataKey(info.dtIni);
    const kFin = dataKey(info.dtFin);

    // ---- quantidade de campos
    const qc = QTD_CAMPOS[tipo];
    for (const r of recs) {
      const n = qc[r.reg];
      if (n && r.f.length !== n) {
        pe('erro', 'Estrutura', `${r.reg} com ${r.f.length} campos; o leiaute exige ${n}`, r.line, r.reg, r.f.length > n ? 'Provável "|" dentro de um texto (descrição, nome, endereço). Remova-o no ERP.' : 'Há campo faltando: confira a versão do leiaute gerada pelo ERP.');
      }
    }

    // ---- documentos C100
    const ehFilhoC100 = tipo === 'ICMS'
      ? (reg) => /^C1\d\d$/.test(reg) && reg !== 'C100'
      : (reg) => ['C101', 'C110', 'C111', 'C120', 'C170', 'C175'].includes(reg);

    const docs = [];
    for (let i = 0; i < recs.length; i++) {
      if (recs[i].reg !== 'C100') continue;
      const d = { rec: recs[i], filhos: [] };
      for (let j = i + 1; j < recs.length && ehFilhoC100(recs[j].reg); j++) d.filhos.push(recs[j]);
      docs.push(d);
    }

    const CANCELADAS = { '02': 'cancelado', '03': 'cancelado extemporâneo', '04': 'denegado', '05': 'numeração inutilizada' };
    for (const d of docs) {
      const r = d.rec;
      const sit = get(r, 6);
      if (!CANCELADAS[sit]) continue;
      const manter = sit === '05' ? [1, 2, 3, 5, 6, 7, 8] : [1, 2, 3, 5, 6, 7, 8, 9];
      const sobrando = r.f.some((v, k) => v !== '' && !manter.includes(k + 1));
      if (sobrando || d.filhos.length) {
        if (op.corrigirCanceladas) {
          for (let k = 1; k <= Math.max(29, r.f.length); k++) if (!manter.includes(k)) set(r, k, '');
          r.f.length = 29;
          d.filhos.forEach((c) => (c.del = true));
          fx('Documentos cancelados', `C100 nº ${get(r, 8)} (${CANCELADAS[sit]}): mantidos só REG, IND_OPER, IND_EMIT, COD_MOD, COD_SIT, SER, NUM_DOC${sit === '05' ? '' : ', CHV_NFE'}` + (d.filhos.length ? `; ${d.filhos.length} registro(s) filho(s) removido(s)` : ''), r.line, 'C100');
          d.filhos = [];
        } else {
          pe('erro', 'Documentos cancelados', `C100 nº ${get(r, 8)} com COD_SIT ${sit} (${CANCELADAS[sit]}) não pode ter valores, participante nem registros filhos`, r.line, 'C100', 'Informe apenas REG, IND_OPER, IND_EMIT, COD_MOD, COD_SIT, SER, NUM_DOC e CHV_NFE.');
        }
      }
    }

    // C100 x C190 (ICMS)
    if (tipo === 'ICMS') {
      const pares = [[21, 6, 'VL_BC_ICMS'], [22, 7, 'VL_ICMS'], [23, 8, 'VL_BC_ICMS_ST'], [24, 9, 'VL_ICMS_ST'], [25, 11, 'VL_IPI']];
      for (const d of docs) {
        const r = d.rec;
        if (CANCELADAS[get(r, 6)]) continue;
        const c190 = d.filhos.filter((c) => c.reg === 'C190');
        if (!c190.length) {
          if (['55', '01', '1B', '04', '65'].includes(get(r, 5))) pe('erro', 'Documentos', `C100 nº ${get(r, 8)} sem registro analítico C190`, r.line, 'C100', 'Todo documento regular deve ter ao menos um C190 (CST/CFOP/alíquota).');
          continue;
        }
        const ajustes = [];
        for (const [i100, i190, nome] of pares) {
          const soma = c190.reduce((s, c) => s + toNum(get(c, i190)), 0);
          if (difere(toNum(get(r, i100)), soma)) {
            if (op.recalcularC100) {
              ajustes.push(`${nome} ${get(r, i100) || '0'} → ${fmt(soma)}`);
              set(r, i100, fmt(soma));
            } else {
              pe('erro', 'Valores', `C100 nº ${get(r, 8)}: ${nome} = ${get(r, i100) || '0'}, mas a soma dos C190 = ${fmt(soma)}`, r.line, 'C100', 'Ative "Recalcular C100 pela soma dos C190" ou corrija na origem.');
            }
          }
        }
        if (ajustes.length) fx('Valores recalculados', `C100 nº ${get(r, 8)}: ${ajustes.join('; ')}`, r.line, 'C100');
        const somaOpr = c190.reduce((s, c) => s + toNum(get(c, 5)), 0);
        if (difere(toNum(get(r, 12)), somaOpr)) pe('aviso', 'Valores', `C100 nº ${get(r, 8)}: VL_DOC = ${get(r, 12)}, soma de VL_OPR dos C190 = ${fmt(somaOpr)}`, r.line, 'C100', 'O VL_DOC deve bater com o documento fiscal; revise os C190.');
      }
    }

    // ---- apuração
    if (tipo === 'ICMS') {
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i];
        if (r.reg !== 'E110') continue;
        const e111 = [];
        for (let j = i + 1; j < recs.length && /^E11[1-6]$/.test(recs[j].reg); j++) if (recs[j].reg === 'E111') e111.push(recs[j]);
        const somaTipo = (t) => e111.filter((e) => get(e, 2)[2] === '0' && get(e, 2)[3] === t).reduce((s, e) => s + toNum(get(e, 4)), 0);
        const esperado = {};
        esperado[4] = somaTipo('0');
        esperado[5] = somaTipo('1');
        esperado[8] = somaTipo('2');
        esperado[9] = somaTipo('3');
        const v = (k) => (esperado[k] !== undefined ? esperado[k] : toNum(get(r, k)));
        const saldo = round2(v(2) + v(3) + v(4) + v(5) - (v(6) + v(7) + v(8) + v(9) + v(10)));
        esperado[11] = saldo > 0 ? saldo : 0;
        esperado[14] = saldo < 0 ? -saldo : 0;
        esperado[13] = round2(esperado[11] - toNum(get(r, 12)));
        if (esperado[13] < 0) {
          pe('erro', 'Apuração ICMS', `E110: deduções (VL_TOT_DED = ${get(r, 12)}) maiores que o saldo apurado (${fmt(esperado[11])})`, r.line, 'E110');
          esperado[13] = 0;
        }
        const ajustes = [];
        for (const k of [4, 5, 8, 9, 11, 13, 14]) {
          if (difere(toNum(get(r, k)), esperado[k])) {
            if (op.recalcularApuracao) { ajustes.push(`${N_E110[k]} ${get(r, k) || '0'} → ${fmt(esperado[k])}`); set(r, k, fmt(esperado[k])); }
            else pe('erro', 'Apuração ICMS', `E110.${N_E110[k]} = ${get(r, k) || '0'}; o valor calculado é ${fmt(esperado[k])}`, r.line, 'E110', [4, 5, 8, 9].includes(k) ? 'Deve ser igual à soma dos E111 do tipo correspondente.' : 'Ative "Recalcular apuração" ou revise o E110.');
          }
        }
        if (ajustes.length) fx('Valores recalculados', `E110: ${ajustes.join('; ')}`, r.line, 'E110');

        // débitos/créditos x documentos (conferência)
        let deb = 0, cred = 0;
        for (const x of recs) {
          if (x.del) continue;
          let cfop, vl;
          if (x.reg === 'C190' || x.reg === 'C590' || x.reg === 'D190' || x.reg === 'D590' || x.reg === 'C490') { cfop = get(x, 3); vl = toNum(get(x, 7)); }
          else continue;
          if (/^[567]/.test(cfop)) deb += vl; else if (/^[123]/.test(cfop)) cred += vl;
        }
        if (difere(toNum(get(r, 2)), deb)) pe('aviso', 'Apuração ICMS', `E110.VL_TOT_DEBITOS = ${get(r, 2) || '0'}; soma do ICMS das saídas (C190/C490/C590/D190/D590) = ${fmt(deb)}`, r.line, 'E110', 'Confira se há outros registros analíticos (C320, C390, C690, C790, C850, D300, D410, D690, D696...) que compõem o total.');
        if (difere(toNum(get(r, 6)), cred)) pe('aviso', 'Apuração ICMS', `E110.VL_TOT_CREDITOS = ${get(r, 6) || '0'}; soma do ICMS das entradas (C190/C590/D190/D590) = ${fmt(cred)}`, r.line, 'E110', 'Confira se há créditos de outros registros analíticos.');
      }
    } else {
      for (const r of recs) {
        if (r.reg !== 'M200' && r.reg !== 'M600') continue;
        const imp = r.reg === 'M200' ? 'PIS' : 'COFINS';
        const v = (k) => toNum(get(r, k));
        const esperado = {};
        esperado[5] = round2(v(2) - v(3) - v(4));
        esperado[8] = round2(esperado[5] - v(6) - v(7));
        esperado[12] = round2(v(9) - v(10) - v(11));
        esperado[13] = round2(esperado[8] + esperado[12]);
        const ajustes = [];
        for (const k of [5, 8, 12, 13]) {
          if (difere(v(k), esperado[k])) {
            if (op.recalcularApuracao) { ajustes.push(`${N_M200[k]} ${get(r, k) || '0'} → ${fmt(esperado[k])}`); set(r, k, fmt(esperado[k])); }
            else pe('erro', `Apuração ${imp}`, `${r.reg}.${N_M200[k]} = ${get(r, k) || '0'}; o valor calculado é ${fmt(esperado[k])}`, r.line, r.reg, 'Ative "Recalcular apuração" ou revise a apuração no PVA.');
          }
        }
        if (esperado[5] < 0 || esperado[8] < 0 || esperado[12] < 0) pe('erro', `Apuração ${imp}`, `${r.reg}: créditos/deduções maiores que a contribuição apurada (resultado negativo)`, r.line, r.reg);
        if (ajustes.length) fx('Valores recalculados', `${r.reg}: ${ajustes.join('; ')}`, r.line, r.reg);
      }
    }

    if (tipo === 'CONTRIB') {
      const ctx = novoContexto(recs);
      conferirMonofasicos(recs, op, fx, pe, ctx);
      tratarAliquotaZero(recs, op, fx, pe, ctx);
      conferirCfopCredito(recs, op, fx, pe, ctx);
      const imp = recalcularBlocoM(recs, ctx, fx, pe);
      recs = recs.filter((r) => !r.del);
      recs = conferirM205(recs, op, fx, pe);
      conferirM100(recs, pe);
      const retirado = { PIS: 0, COFINS: 0 };
      ctx.retirados.forEach((x) => (retirado[x.imp] += x.vl));
      if (ctx.retirados.some((x) => x.vl > 0)) {
        const rec = round2(imp.recolher.PIS + imp.recolher.COFINS);
        const sld = round2(imp.saldo.PIS + imp.saldo.COFINS);
        info.impacto = { creditoRetirado: round2(retirado.PIS + retirado.COFINS), aRecolher: rec, saldoCredito: sld };
        pe('aviso', 'Impacto fiscal', `Créditos retirados dos documentos: PIS ${fmt(retirado.PIS)} + COFINS ${fmt(retirado.COFINS)}. Contribuição a recolher: ${rec > 0 ? '+' + fmt(rec) : 'sem alteração'}. Saldo de crédito a transportar: ${sld > 0 ? '-' + fmt(sld) : 'sem alteração'}.`, null, 'M200',
          rec > 0 ? 'A contribuição a recolher aumentou: confira o DARF/DCTFWeb antes de transmitir.' : 'O valor a recolher deste período não muda; só diminui o crédito que sobra para os próximos meses.');
      }
    }

    // ---- remove registros marcados
    recs = recs.filter((r) => !r.del);

    // ---- cadastros não referenciados
    const CADASTROS = [
      ['0150', ['0175'], 'participante'],
      ['0200', ['0205', '0206', '0210', '0220', '0221'], 'item'],
      ['0190', [], 'unidade'],
      ['0400', [], 'natureza da operação'],
      ['0450', [], 'informação complementar'],
      ['0460', [], 'observação'],
    ];
    const ignorarNaBusca = (reg) => reg === '0000' || reg === '0001' || reg[0] === '9' || /^.(001|990)$/.test(reg);
    for (const [dono, filhos, desc] of CADASTROS) {
      const usados = new Set();
      for (const r of recs) {
        if (r.reg === dono || ignorarNaBusca(r.reg)) continue;
        for (let k = 1; k < r.f.length; k++) if (r.f[k]) usados.add(r.f[k]);
      }
      let removendo = false;
      let qtd = 0;
      for (const r of recs) {
        if (r.reg === dono) {
          const cod = get(r, 2);
          removendo = !usados.has(cod);
          if (removendo) {
            if (op.removerNaoReferenciados) { r.del = true; qtd++; fx('Cadastros sem uso', `${dono} código "${cod}" (${desc}) não era utilizado em nenhum registro — removido`, r.line, dono); }
            else pe('erro', 'Cadastros sem uso', `${dono} código "${cod}" (${desc}) não é referenciado por nenhum registro`, r.line, dono, 'O PVA rejeita cadastros sem movimento. Exclua o registro ou ative a remoção automática.');
          }
        } else if (filhos.includes(r.reg)) {
          if (removendo && op.removerNaoReferenciados) r.del = true;
        } else removendo = false;
      }
      if (qtd) recs = recs.filter((r) => !r.del);
    }

    // ---- referências e consistência de documentos
    const parts = new Map();
    const itens = new Set();
    const unids = new Set();
    const nats = new Set();
    for (const r of recs) {
      if (r.reg === '0150') parts.set(get(r, 2), get(r, 5) || get(r, 6));
      else if (r.reg === '0200') itens.add(get(r, 2));
      else if (r.reg === '0190') unids.add(get(r, 2));
      else if (r.reg === '0400') nats.add(get(r, 2));
    }
    const cnpjEstab = new Set([info.cnpj]);
    for (const r of recs) if (r.reg === '0140') cnpjEstab.add(get(r, 4));

    const vistos = new Map();
    for (const r of recs) {
      const reg = r.reg;
      if (['C100', 'C500', 'D100'].includes(reg)) {
        const cp = get(r, 4);
        if (cp && !parts.has(cp)) pe('erro', 'Referências', `${reg}: participante "${cp}" não existe no cadastro 0150`, r.line, reg, 'Inclua o participante no registro 0150 (cadastro do ERP).');
      }
      if (reg === 'C170') {
        const it = get(r, 3), un = get(r, 6), nat = get(r, 12);
        if (it && !itens.has(it)) pe('erro', 'Referências', `C170: item "${it}" não existe no cadastro 0200`, r.line, reg);
        if (un && !unids.has(un)) pe('erro', 'Referências', `C170: unidade "${un}" não existe no cadastro 0190`, r.line, reg);
        if (tipo === 'ICMS' && nat && !nats.has(nat)) pe('erro', 'Referências', `C170: natureza "${nat}" não existe no cadastro 0400`, r.line, reg);
      }
      if (reg === '0200') {
        const un = get(r, 6);
        if (un && !unids.has(un)) pe('erro', 'Referências', `0200 item "${get(r, 2)}": unidade "${un}" não existe no 0190`, r.line, reg);
      }
      if (reg === 'H010') {
        const it = get(r, 2), un = get(r, 3);
        if (it && !itens.has(it)) pe('erro', 'Referências', `H010: item "${it}" não existe no cadastro 0200`, r.line, reg);
        if (un && !unids.has(un)) pe('erro', 'Referências', `H010: unidade "${un}" não existe no cadastro 0190`, r.line, reg);
      }
      if (reg !== 'C100') continue;

      const sit = get(r, 6), mod = get(r, 5), num = get(r, 8), chv = get(r, 9), emit = get(r, 3);
      const cancelada = !!CANCELADAS[sit];
      // duplicidade
      const chaveDup = chv || [get(r, 2), emit, get(r, 4), mod, get(r, 7), num].join('|');
      if (vistos.has(chaveDup)) pe('erro', 'Duplicidade', `C100 nº ${num} duplicado (mesmo documento já informado na linha ${vistos.get(chaveDup)})`, r.line, reg, 'Exclua a duplicidade no ERP.');
      else vistos.set(chaveDup, r.line);

      // chave NF-e
      if (['55', '65'].includes(mod) && sit !== '05') {
        if (!chv) pe('erro', 'Chave NF-e', `C100 nº ${num}: CHV_NFE obrigatória para modelo ${mod}`, r.line, reg);
        else if (!/^\d{6}[0-9A-Z]{14}\d{24}$/.test(chv)) pe('erro', 'Chave NF-e', `C100 nº ${num}: CHV_NFE "${chv}" deve ter 44 posições`, r.line, reg);
        else {
          if (chaveDV(chv.slice(0, 43)) !== +chv[43]) pe('erro', 'Chave NF-e', `C100 nº ${num}: dígito verificador da chave ${chv} não confere`, r.line, reg, 'Confira a chave no XML/portal da NF-e.');
          if (chv.slice(20, 22) !== mod) pe('erro', 'Chave NF-e', `C100 nº ${num}: modelo na chave (${chv.slice(20, 22)}) difere de COD_MOD (${mod})`, r.line, reg);
          if (num && +chv.slice(25, 34) !== +num) pe('erro', 'Chave NF-e', `C100: NUM_DOC ${num} difere do número contido na chave (${+chv.slice(25, 34)})`, r.line, reg);
          const ser = get(r, 7);
          if (ser !== '' && /^\d+$/.test(ser) && +chv.slice(22, 25) !== +ser) pe('aviso', 'Chave NF-e', `C100 nº ${num}: SER ${ser} difere da série na chave (${+chv.slice(22, 25)})`, r.line, reg);
          const cnpjChave = chv.slice(6, 20);
          if (emit === '0' && tipo === 'ICMS' && info.cnpj && cnpjChave !== info.cnpj) pe('erro', 'Chave NF-e', `C100 nº ${num} de emissão própria, mas o CNPJ da chave (${cnpjChave}) não é o do contribuinte`, r.line, reg, 'Provável nota de terceiro lançada como emissão própria (IND_EMIT).');
          if (emit === '0' && tipo === 'CONTRIB' && !cnpjEstab.has(cnpjChave)) pe('aviso', 'Chave NF-e', `C100 nº ${num} de emissão própria com CNPJ na chave (${cnpjChave}) diferente dos estabelecimentos do 0140`, r.line, reg);
          if (emit === '1' && !cancelada) {
            const cp = parts.get(get(r, 4));
            if (cp && cp.length === 14 && cp !== cnpjChave) pe('aviso', 'Chave NF-e', `C100 nº ${num} de terceiros: CNPJ da chave (${cnpjChave}) difere do participante ${get(r, 4)} (${cp})`, r.line, reg);
          }
        }
      }
      if (!cancelada && mod === '55' && !get(r, 4)) pe('erro', 'Documentos', `C100 nº ${num} modelo 55 sem COD_PART`, r.line, reg);

      // datas x período
      if (!cancelada && kIni && kFin) {
        const kDoc = dataKey(get(r, 10));
        const kES = dataKey(get(r, 11));
        const nivel = tipo === 'ICMS' ? 'erro' : 'aviso';
        if (kDoc && kDoc > kFin) pe(nivel, 'Datas', `C100 nº ${num}: DT_DOC ${dataBR(get(r, 10))} posterior ao fim do período`, r.line, reg);
        if (kES && (kES < kIni || kES > kFin)) pe(nivel, 'Datas', `C100 nº ${num}: DT_E_S ${dataBR(get(r, 11))} fora do período ${info.periodo}`, r.line, reg, 'Documentos de outro período devem ir para a escrituração do mês correto (ou COD_SIT 01 — extemporâneo).');
      }
    }

    // ---- reconstrução dos blocos
    const saida = montarArquivo(recs, r0, tipo, T, op, info, fx, pe);
    return resultado(info, saida, correcoes, pendencias, info);
  }

  function montarArquivo(recs, r0, tipo, T, op, info, fx, pe) {
    const ordem = T.blocos;
    const porBloco = new Map();
    const ordemVista = [];
    const ind001 = {};
    const qtd990 = {};
    const antigo9900 = new Map();
    let antigo9999 = null;

    for (const r of recs) {
      if (r === r0) continue;
      const b = r.bloco;
      if (b === '9') {
        if (r.reg === '9900') antigo9900.set(get(r, 2), get(r, 3));
        if (r.reg === '9999') antigo9999 = get(r, 2);
        continue;
      }
      if (r.reg === b + '001') { ind001[b] = { v: get(r, 2), line: r.line }; continue; }
      if (r.reg === b + '990') { qtd990[b] = { v: get(r, 2), line: r.line }; continue; }
      if (!porBloco.has(b)) { porBloco.set(b, []); ordemVista.push(b); }
      porBloco.get(b).push(r);
    }

    if (!op.reordenarBlocos) {
      // mesmo sem reordenar, totais precisam ser recalculados; verifica ordem
      const idx = ordemVista.map((b) => ordem.indexOf(b));
      if (idx.some((v, i) => i && v < idx[i - 1])) pe('erro', 'Estrutura', 'Blocos fora da ordem do leiaute', null, null, `Ordem exigida: ${ordem.join(', ')}`);
    } else {
      const idx = ordemVista.map((b) => ordem.indexOf(b));
      if (idx.some((v, i) => i && v < idx[i - 1])) fx('Estrutura', `Blocos reordenados conforme o leiaute (${ordem.join(', ')})`);
    }

    const estranhos = ordemVista.filter((b) => !ordem.includes(b));
    estranhos.forEach((b) => pe('erro', 'Estrutura', `Bloco ${b} não pertence à ${T.nome}`, porBloco.get(b)[0].line, null, 'Confira se o arquivo não mistura escriturações diferentes.'));

    const blocosSaida = ordem.filter((b) => b !== '9');
    // blocos opcionais por período (B só a partir de 2019 na EFD ICMS/IPI)
    const ano = +String(info.dtIni).slice(4);
    const listaBlocos = blocosSaida.filter((b) => !(tipo === 'ICMS' && b === 'B' && ano && ano < 2019 && !porBloco.has('B')));
    for (const b of estranhos) listaBlocos.push(b);

    const out = [r0];
    const contagem = new Map();
    const conta = (reg) => contagem.set(reg, (contagem.get(reg) || 0) + 1);
    conta('0000');

    for (const b of listaBlocos) {
      const dados = porBloco.get(b) || [];
      if (!dados.length && b !== '0' && !ind001[b] && !qtd990[b]) fx('Blocos ausentes', `Bloco ${b} não existia — incluídos ${b}001 (sem movimento) e ${b}990`);
      const ind = b === '0' || dados.length ? '0' : '1';
      if (ind001[b] && ind001[b].v !== ind) fx('Totalizadores', `${b}001.IND_MOV "${ind001[b].v}" → "${ind}" (${ind === '0' ? 'bloco com dados' : 'bloco sem dados'})`, ind001[b].line, b + '001');
      const abertura = { reg: b + '001', f: [b + '001', ind], bloco: b };
      const linhasBloco = (b === '0' ? 1 : 0) + 1 + dados.length + 1;
      const fech = { reg: b + '990', f: [b + '990', String(linhasBloco)], bloco: b };
      if (qtd990[b] && qtd990[b].v !== String(linhasBloco)) fx('Totalizadores', `${b}990.QTD_LIN_${b}: ${qtd990[b].v} → ${linhasBloco}`, qtd990[b].line, b + '990');
      out.push(abertura); conta(abertura.reg);
      for (const r of dados) { out.push(r); conta(r.reg); }
      out.push(fech); conta(fech.reg);
    }

    // bloco 9
    const regs9 = ['9001', '9900', '9990', '9999'];
    const tiposReg = [...contagem.keys(), ...regs9];
    const n9900 = tiposReg.length;
    contagem.set('9001', 1);
    contagem.set('9900', n9900);
    contagem.set('9990', 1);
    contagem.set('9999', 1);
    out.push({ reg: '9001', f: ['9001', '0'], bloco: '9' });
    const dif9900 = [];
    for (const reg of tiposReg) {
      const n = String(contagem.get(reg));
      out.push({ reg: '9900', f: ['9900', reg, n], bloco: '9' });
      const ant = antigo9900.get(reg);
      if (ant !== n) dif9900.push(`${reg}: ${ant === undefined ? 'ausente' : ant} → ${n}`);
    }
    for (const [reg] of antigo9900) if (!contagem.has(reg)) dif9900.push(`${reg}: removido (registro não existe no arquivo)`);
    if (!antigo9900.size) fx('Totalizadores', `Registros 9900 não existiam — gerados ${n9900} totalizadores por tipo de registro`, null, '9900');
    else if (dif9900.length > 8) fx('Totalizadores', `9900 reconstruído: ${dif9900.length} totalizadores corrigidos (${dif9900.slice(0, 6).join('; ')}; ...)`, null, '9900');
    else dif9900.forEach((d) => fx('Totalizadores', `9900 do registro ${d}`, null, '9900'));
    out.push({ reg: '9990', f: ['9990', String(n9900 + 3)], bloco: '9' });
    const total = out.length + 1;
    out.push({ reg: '9999', f: ['9999', String(total)], bloco: '9' });
    if (antigo9999 !== String(total)) fx('Totalizadores', `9999.QTD_LIN: ${antigo9999 === null ? 'ausente' : antigo9999} → ${total}`, null, '9999');
    return out;
  }

  function resultado(info, recs, correcoes, pendencias, extra) {
    const texto = recs.map((r) => '|' + r.f.join('|') + '|').join('\r\n') + '\r\n';
    const pend = pendencias.items.slice().sort((a, b) => (a.nivel === b.nivel ? (a.line || 0) - (b.line || 0) : a.nivel === 'erro' ? -1 : 1));
    return {
      versao: VERSION,
      info: info || {},
      texto,
      bytes: codificarLatin1(texto),
      linhasNovas: recs.length,
      correcoes: correcoes.items,
      correcoesPorCategoria: correcoes.counts,
      totalCorrecoes: correcoes.total(),
      pendencias: pend,
      pendenciasPorCategoria: pendencias.counts,
      totalErros: pend.filter((p) => p.nivel === 'erro').length,
      totalAvisos: pend.filter((p) => p.nivel === 'aviso').length,
      linhasOriginais: extra && extra.linhasOriginais,
    };
  }

  // Leitura rápida do registro 0000: tipo de escrituração, CNPJ e nome do contribuinte.
  function identificar(bytes) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    const n = Math.min(bytes.length, 4096);
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(bytes[i]);
    const linha = s.split(/\r\n|\n|\r/).find((l) => /\|0000\|/.test(l));
    if (!linha) return null;
    const f = linha.slice(linha.indexOf('|0000|') + 1).split('|').map((x) => x.trim());
    const limpa = (v) => (v || '').replace(/[.\-\/\s]/g, '').toUpperCase();
    const contrib = f.length - 1 === 14 || (f.length - 1 < 15 && /^\d{8}$/.test(f[5] || '') && !/^\d{8}$/.test(f[3] || ''));
    if (contrib) return { tipo: 'CONTRIB', cnpj: limpa(f[8]), nome: f[7] || '' };
    return { tipo: 'ICMS', cnpj: limpa(f[6]) || limpa(f[7]), nome: f[5] || '' };
  }

  return { processar, identificar, OPCOES_PADRAO, TIPOS, VERSION, _t: { cnpjValido, cpfValido, chaveDV, corrigirNumero, corrigirData, dataValida } };
});
