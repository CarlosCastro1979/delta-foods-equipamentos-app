/**
 * Regras de férias: equipa exclusiva, linha do DG, início, saldo, aprovação, quem vê quem.
 * node scripts/test-ferias.js
 */
const fs = require('fs');
const path = require('path');
const F = require('../ferias.js');

let falhas = 0;
function ok(cond, msg) {
  if (!cond) {
    falhas++;
    console.error('FAIL', msg);
  }
}

function store(extra) {
  const saldos = {};
  F.pessoas.forEach(p => { saldos[p.id] = { dias: 30, historico: [] }; });
  return { saldos, pedidos: extra || [] };
}
function ped(pessoaId, inicio, fim, status, id) {
  return { id: id || (pessoaId + inicio), pessoaId, inicio, fim, status: status || 'aprovado' };
}

const paulo = F.pessoa('paulo');
const filipe = F.pessoa('filipe');
const andrea = F.pessoa('andrea');
const danielaK = F.pessoa('daniela-k');
const christian = F.pessoa('christian');
const danielaS = F.pessoa('daniela-s');
const helcio = F.pessoa('helcio');
const carlos = F.pessoa('carlos');
const diogo = F.pessoa('diogo');
const marcio = F.pessoa('marcio');
const massimo = F.pessoa('massimo');
const eduardo = F.pessoa('eduardo');
const marcelo = F.pessoa('marcelo');
const ricardo = F.pessoa('ricardo');
const fernando = F.pessoa('fernando');

ok(F.pessoaPorNome('Daniela Santos').id === 'daniela-s', 'Daniela Santos é a Daniela Silva do Horeca');
ok(F.pessoaPorNome('Daniela Kucinsky').id === 'daniela-k', 'alias Kucinsky');
ok(F.pessoaPorNome('Hélcio Grégio').id === 'helcio', 'Hélcio');
ok(F.pessoaPorNome('Eduardo Moreira').id === 'eduardo', 'Eduardo Moreira');

ok(F.pascoa(2024).month === 3 && F.pascoa(2024).day === 31, 'Páscoa 2024');
ok(F.pascoa(2025).month === 4 && F.pascoa(2025).day === 20, 'Páscoa 2025');
ok(F.pascoa(2026).month === 4 && F.pascoa(2026).day === 5, 'Páscoa 2026');
const fer26 = F.feriadosAno(2026).map(f => f.iso);
ok(fer26.indexOf('2026-04-03') >= 0, 'Sexta-feira Santa 2026');
ok(fer26.indexOf('2026-02-16') >= 0 && fer26.indexOf('2026-02-17') >= 0, 'Carnaval 2026');
ok(fer26.indexOf('2026-06-04') >= 0, 'Corpus Christi 2026');
ok(fer26.indexOf('2026-07-09') >= 0, '9 de julho SP');
ok(fer26.indexOf('2026-11-20') >= 0, 'Consciência Negra');

ok(F.dias('2026-01-30', '2026-02-02') === 4, 'dias corridos inclusivos');
ok(F.motivoInicio('2026-01-08', '2026-01-01').indexOf('quinta') >= 0, 'quinta bloqueada');
ok(F.motivoInicio('2026-01-09', '2026-01-01').indexOf('sexta') >= 0, 'sexta bloqueada');
ok(F.motivoInicio('2026-01-11', '2026-01-01').indexOf('domingo') >= 0, 'domingo bloqueado');
ok(F.motivoInicio('2026-01-10', '2026-01-01').indexOf('domingo') >= 0, 'sábado antes de domingo');
ok(F.motivoInicio('2026-04-20', '2026-01-01').indexOf('Tiradentes') >= 0, 'véspera de Tiradentes');
ok(F.motivoInicio('2026-04-01', '2026-01-01').indexOf('Sexta-feira Santa') >= 0, 'dois dias antes da Sexta-feira Santa');
ok(F.motivoInicio('2026-01-05', '2026-01-01') === '', 'segunda 5 Jan 2026 pode começar');
ok(F.motivoInicio('2025-12-01', '2026-01-01').indexOf('já passou') >= 0, 'início no passado');

const base = store();
let r = F.validarPedido(base, 'paulo', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(r.ok && r.dias === 14 && r.status === 'pendente_chefe', 'Paulo 14 dias vai ao chefe');
ok(F.estadoInicial(filipe) === 'pendente_rh', 'Filipe começa no RH');
ok(F.estadoInicial(carlos) === 'aprovado', 'Carlos grava aprovado');
ok(F.estadoInicial(eduardo) === 'pendente_chefe', 'Eduardo passa pelo Massimo');
ok(F.estadoInicial(marcelo) === 'pendente_rh', 'Marcelo começa no RH');
ok(F.estadoInicial(andrea) === 'pendente_rh', 'Andrea começa no RH');

const horeca = store([ped('paulo', '2026-01-05', '2026-01-18', 'pendente_chefe')]);
r = F.validarPedido(horeca, 'daniela-s', '2026-01-07', '2026-01-13', { hoje: '2026-01-01' });
ok(!r.ok && r.erro.indexOf('Paulo Fontes') >= 0, 'pedido pendente bloqueia a Daniela Silva: ' + (r.erro || ''));
r = F.validarPedido(horeca, 'filipe', '2026-01-12', '2026-01-18', { hoje: '2026-01-01' });
ok(!r.ok && r.erro.indexOf('Paulo Fontes') >= 0, 'Filipe não coincide com o Horeca: ' + (r.erro || ''));
r = F.validarPedido(horeca, 'helcio', '2026-01-05', '2026-01-09', { hoje: '2026-01-01' });
ok(!r.ok, 'Hélcio não coincide');
r = F.validarPedido(horeca, 'andrea', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(r.ok, 'Andrea pode coincidir com o Horeca');
r = F.validarPedido(horeca, 'carlos', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(r.ok, 'Carlos pode coincidir com o Horeca');
const comAndrea = store([ped('andrea', '2026-01-05', '2026-01-18', 'aprovado')]);
r = F.validarPedido(comAndrea, 'carlos', '2026-01-07', '2026-01-13', { hoje: '2026-01-01' });
ok(!r.ok && r.erro.indexOf('Andrea') >= 0, 'Carlos não coincide com a Andrea: ' + (r.erro || ''));
r = F.validarPedido(comAndrea, 'filipe', '2026-01-07', '2026-01-13', { hoje: '2026-01-01' });
ok(r.ok, 'Filipe pode coincidir com a Andrea');
r = F.validarPedido(comAndrea, 'diogo', '2026-01-07', '2026-01-13', { hoje: '2026-01-01' });
ok(r.ok, 'Diogo pode coincidir com a Andrea');
const comCarlos = store([ped('carlos', '2026-01-05', '2026-01-18', 'aprovado')]);
r = F.validarPedido(comCarlos, 'andrea', '2026-01-07', '2026-01-13', { hoje: '2026-01-01' });
ok(!r.ok && r.erro.indexOf('Carlos') >= 0, 'Andrea não coincide com o Carlos: ' + (r.erro || ''));
r = F.validarPedido(comCarlos, 'massimo', '2026-01-07', '2026-01-13', { hoje: '2026-01-01' });
ok(r.ok, 'Massimo pode coincidir com o Carlos');
ok(F.dirComercialConta(2027) === false, 'Dir. Comercial não conta em 2027');
ok(F.dirComercialConta(2026) === false, 'Dir. Comercial ainda não entrou em 2026');
ok(F.dirComercialConta(2028) === true, 'Dir. Comercial conta a partir de 2028');
r = F.validarPedido(horeca, 'diogo', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(r.ok, 'Diogo pode coincidir');
r = F.validarPedido(horeca, 'daniela-s', '2026-01-19', '2026-01-23', { hoje: '2026-01-01' });
ok(r.ok, 'depois do período do Paulo o dia fica livre');

const recusado = store([ped('paulo', '2026-01-05', '2026-01-18', 'recusado')]);
r = F.validarPedido(recusado, 'filipe', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(r.ok, 'recusado não bloqueia');
const cancelado = store([ped('paulo', '2026-01-05', '2026-01-18', 'cancelado')]);
r = F.validarPedido(cancelado, 'helcio', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(r.ok, 'cancelado não bloqueia');

const at = store([ped('ricardo', '2026-03-02', '2026-03-16', 'aprovado')]);
r = F.validarPedido(at, 'fernando', '2026-03-02', '2026-03-06', { hoje: '2026-01-01' });
ok(!r.ok, 'AT só 1 de cada vez');
r = F.validarPedido(at, 'marcelo', '2026-03-10', '2026-03-16', { hoje: '2026-01-01' });
ok(!r.ok, 'Marcelo não coincide com o Ricardo');

const dist = store([ped('massimo', '2026-03-02', '2026-03-16', 'pendente_dg')]);
r = F.validarPedido(dist, 'eduardo', '2026-03-16', '2026-03-20', { hoje: '2026-01-01' });
ok(!r.ok, 'Massimo e Eduardo não coincidem no último dia');

const linha = store([ped('andrea', '2026-01-05', '2026-01-18', 'pendente_dg'), ped('filipe', '2026-01-05', '2026-01-18', 'pendente_dg')]);
r = F.validarPedido(linha, 'marcio', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(r.ok, 'Marcio coincide com a linha do DG');
r = F.validarPedido(linha, 'diogo', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(r.ok, 'Diogo e Marcio não se bloqueiam');
const andreaTeam = store([ped('christian', '2026-01-05', '2026-01-18', 'aprovado')]);
r = F.validarPedido(andreaTeam, 'daniela-k', '2026-01-07', '2026-01-13', { hoje: '2026-01-01' });
ok(!r.ok, 'Daniela Kucinski não coincide com o Christian');
r = F.validarPedido(andreaTeam, 'andrea', '2026-01-05', '2026-01-09', { hoje: '2026-01-01' });
ok(!r.ok, 'Andrea não coincide com a equipa dela');

const semSaldo = { saldos: {}, pedidos: [] };
r = F.validarPedido(semSaldo, 'paulo', '2026-01-05', '2026-01-18', { hoje: '2026-01-01' });
ok(!r.ok && r.erro.indexOf('RH') >= 0, 'sem saldo não marca');
const curto = store();
curto.saldos.paulo = { dias: 10, historico: [] };
r = F.validarPedido(curto, 'paulo', '2026-01-05', '2026-01-20', { hoje: '2026-01-01' });
ok(!r.ok && r.erro.indexOf('disponíveis') >= 0, 'não marca acima do saldo');

const frac = store([ped('paulo', '2026-01-05', '2026-01-14', 'aprovado')]);
r = F.validarPedido(frac, 'paulo', '2026-02-02', '2026-02-05', { hoje: '2026-01-01' });
ok(!r.ok && r.erro.indexOf('5 dias') >= 0, 'período curto demais');
r = F.validarPedido(frac, 'paulo', '2026-02-02', '2026-02-06', { hoje: '2026-01-01' });
ok(r.ok, '5 dias depois de um período de 10? espera 14');
// 2026-01-05 a 2026-01-14 = 10 dias, não 14. O teste acima esperava 5 dias OK só se já houver 14 ou restar 14.
// 10 + 5 = 15, resta 15 >= 14, então PODE. Confirmar.
ok(F.dias('2026-01-05', '2026-01-14') === 10, '10 dias');
const doisCurtos = store([
  ped('paulo', '2026-01-05', '2026-01-14', 'aprovado'),
  ped('paulo', '2026-02-02', '2026-02-11', 'aprovado'),
]);
r = F.validarPedido(doisCurtos, 'paulo', '2026-03-02', '2026-03-11', { hoje: '2026-01-01' });
ok(!r.ok && r.erro.indexOf('14') >= 0, 'três períodos sem um de 14');
const com14 = store([ped('paulo', '2026-01-05', '2026-01-18', 'aprovado')]);
r = F.validarPedido(com14, 'paulo', '2026-02-02', '2026-02-06', { hoje: '2026-01-01' });
ok(r.ok && r.dias === 5, '5 dias depois de um período de 14');

ok(F.podeVer(paulo, filipe) && F.podeVer(paulo, danielaS) && F.podeVer(paulo, helcio), 'Paulo vê a equipa Horeca');
ok(!F.podeVer(paulo, carlos) && !F.podeVer(paulo, andrea), 'Paulo não vê o DG nem a Andrea');
ok(F.podeVer(filipe, carlos) && F.podeVer(filipe, paulo) && !F.podeVer(filipe, andrea), 'Filipe vê o chefe e o Horeca');
ok(F.podeVer(andrea, carlos) && F.podeVer(andrea, danielaK) && F.podeVer(andrea, christian) && !F.podeVer(andrea, paulo), 'Andrea vê o DG e a equipa dela');
ok(F.podeVer(diogo, carlos) && !F.podeVer(diogo, marcio), 'Diogo vê o chefe e não o Marcio');
ok(F.podeVer(ricardo, marcelo) && F.podeVer(ricardo, fernando) && !F.podeVer(ricardo, carlos), 'Ricardo vê a AT e não o DG');
ok(F.podeVer(carlos, paulo) && F.podeVer(carlos, fernando), 'Carlos vê todos');
ok(F.podeEditarSaldo(andrea) && F.podeEditarSaldo(danielaK) && F.podeEditarSaldo(carlos), 'RH e DG editam saldos');
ok(!F.podeEditarSaldo(filipe) && !F.podeVer(danielaK, paulo), 'Filipe não edita saldos e a Daniela K não vê o Horeca');

const pedidoPaulo = ped('paulo', '2026-01-05', '2026-01-18', 'pendente_chefe', 'p1');
ok(F.podeDecidir(filipe, pedidoPaulo) && !F.podeDecidir(andrea, pedidoPaulo) && !F.podeDecidir(carlos, pedidoPaulo), 'o Paulo começa no Filipe');
const aprovadoChefe = Object.assign({}, pedidoPaulo);
ok(F.aplicarDecisao(aprovadoChefe, filipe, 'aprovar', '', '2026-01-02T12:00:00.000Z').ok, 'Filipe aprova');
ok(aprovadoChefe.status === 'pendente_rh', 'depois do chefe fica no RH');
ok(F.podeDecidir(andrea, aprovadoChefe) && F.podeDecidir(danielaK, aprovadoChefe) && !F.podeDecidir(carlos, aprovadoChefe), 'RH aprova antes do DG');
const noRh = Object.assign({}, aprovadoChefe);
ok(F.aplicarDecisao(noRh, danielaK, 'aprovar', '', '2026-01-02T15:00:00.000Z').ok, 'Daniela K valida no RH');
ok(noRh.status === 'pendente_dg' && noRh.rhPor === 'Daniela Kucinski', 'depois do RH fica no DG');
const peloDg = Object.assign({}, noRh);
ok(F.aplicarDecisao(peloDg, carlos, 'aprovar', '', '2026-01-03T12:00:00.000Z').ok, 'DG aprova');
ok(peloDg.status === 'aprovado' && peloDg.dgPor === 'Carlos Castro', 'DG fecha');
const doFilipe = ped('filipe', '2026-02-02', '2026-02-15', 'pendente_rh', 'f1');
ok(F.podeDecidir(andrea, doFilipe) && !F.podeDecidir(filipe, doFilipe) && !F.podeDecidir(carlos, doFilipe), 'linha directa começa no RH');
const daAndrea = ped('andrea', '2026-02-02', '2026-02-15', 'pendente_rh', 'a1');
ok(F.podeDecidir(danielaK, daAndrea) && !F.podeDecidir(andrea, daAndrea), 'a Andrea não aprova o próprio pedido no RH');
const recusaVazia = Object.assign({}, pedidoPaulo);
ok(F.aplicarDecisao(recusaVazia, filipe, 'recusar', '   ').ok === false, 'recusa sem comentário não segue');
const recusa = Object.assign({}, pedidoPaulo);
ok(F.aplicarDecisao(recusa, filipe, 'recusar', 'Muda para a semana seguinte.', '2026-01-02T12:00:00.000Z').ok, 'recusa com comentário');
ok(recusa.status === 'recusado' && recusa.recusaNota === 'Muda para a semana seguinte.', 'o comentário fica no pedido');

const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
ok(index.indexOf('src="ferias.js?') >= 0, 'script ferias no index');
ok(F.pessoa('carlos').uteis === true, 'Carlos conta dias úteis');
r = F.validarPedido(store(), 'carlos', '2026-01-08', '2026-01-08', { hoje: '2026-01-01' });
ok(r.ok && r.dias === 1, 'Carlos pode começar à quinta: ' + (r.erro || r.dias));
r = F.validarPedido({ saldos: {}, pedidos: [], diasEmpresa: [] }, 'carlos', '2026-01-05', '2026-01-09', { hoje: '2026-01-01' });
ok(r.ok && r.dias === 5, 'Carlos tem 30 úteis e a semana conta 5: ' + (r.erro || r.dias));
var comEmpresa = store();
comEmpresa.diasEmpresa = [{ iso: '2026-12-31' }];
r = F.validarPedido(comEmpresa, 'carlos', '2026-12-28', '2027-01-01', { hoje: '2026-01-01' });
ok(r.ok && r.dias === 3, '31 dez da empresa não conta para o Carlos: ' + (r.erro || r.dias));
r = F.validarPedido(comEmpresa, 'paulo', '2026-12-28', '2027-01-01', { hoje: '2026-01-01' });
ok(r.ok && r.dias === 5, '31 dez conta para o Paulo: ' + (r.erro || r.dias));
const mapaCal = F.contagemMes(store([
  ped('andrea', '2026-03-02', '2026-03-06'),
  ped('filipe', '2026-03-04', '2026-03-10'),
  ped('paulo', '2026-03-04', '2026-03-04', 'recusado'),
  ped('andrea', '2026-03-02', '2026-03-03', 'pendente_rh', 'andrea-2'),
]), ['andrea', 'filipe', 'paulo', 'carlos'], 2026, 3);
ok(mapaCal['2026-03-02'] && mapaCal['2026-03-02'].length === 1, 'um dia com uma pessoa');
ok(mapaCal['2026-03-04'] && mapaCal['2026-03-04'].length === 2 && mapaCal['2026-03-04'].indexOf('paulo') < 0, 'duas equipas no mesmo dia');

ok(F.podeRegistarHistorico(carlos) && !F.podeRegistarHistorico(andrea) && !F.podeRegistarHistorico(filipe), 'só o administrador regista histórico');
r = F.validarPedido(store(), 'paulo', '2026-01-08', '2026-01-22', { hoje: '2026-12-18' });
ok(!r.ok && r.erro.indexOf('já passou') >= 0, 'pedido normal não aceita 2026 já passado');
r = F.validarPedido({ saldos: {}, pedidos: [] }, 'paulo', '2026-01-08', '2026-01-22', { hoje: '2026-12-18', historico: true });
ok(r.ok && r.dias === 15, 'histórico de 2026 entra sem saldo e sem regra de início: ' + (r.erro || r.dias));
const horecaPassado = store([ped('paulo', '2026-03-02', '2026-03-16', 'aprovado')]);
r = F.validarPedido(horecaPassado, 'daniela-s', '2026-03-02', '2026-03-16', { hoje: '2026-12-18', historico: true });
ok(r.ok, 'histórico pode sobrepor a mesma equipa: ' + (r.erro || ''));
r = F.validarPedido(horecaPassado, 'paulo', '2026-03-10', '2026-03-20', { hoje: '2026-12-18', historico: true });
ok(!r.ok && r.erro.indexOf('Já tens') >= 0, 'histórico não duplica os dias da mesma pessoa');
const curtoHist = store();
curtoHist.saldos.paulo = { dias: 10, historico: [] };
r = F.validarPedido(curtoHist, 'paulo', '2026-02-02', '2026-02-20', { hoje: '2026-12-18', historico: true });
ok(r.ok && r.dias === 19, 'histórico pode passar o saldo carregado: ' + (r.erro || r.dias));
ok(!mapaCal['2026-03-11'], 'dia vazio fora dos períodos');
ok(fs.readFileSync(path.join(__dirname, '..', 'ferias.js'), 'utf8').indexOf('És o DG') < 0, 'sem texto de DG no ecrã');
ok(index.indexOf('id="home-ferias-card"') >= 0, 'cartão na home');
ok(index.indexOf('id="panel-ferias"') >= 0, 'painel');
const buildLine = index.split('\n')[1] || '';
ok(/^<!-- dfb-build: .+-->$/.test(buildLine.trim()), 'dfb-build numa linha');
const mKeep = index.match(/CACHE_KEEP = '([^']+)'/);
const mSw = sw.match(/const CACHE = '([^']+)'/);
ok(!!(mKeep && mSw && mKeep[1] === mSw[1]), 'CACHE_KEEP igual ao sw');

if (falhas) {
  console.error(falhas + ' falhas');
  process.exit(1);
}
console.log('ok');
