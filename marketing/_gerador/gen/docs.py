import os
OUT = os.environ['OUT']
LINK = 'crewolada.com/prereveillon'
TAGS = '#Crewolada #CrewLovers #PreReveillon #BlackMusicCrista #BlackGospel #HipHopGospel #CharmeGospel #FestaGospel #GospelRJ #ZonaOeste #Bangu #BanguAtleticoClube #RioDeJaneiro'

DAYS = {}

def day(folder, titulo, formato, horario, objetivo, arquivos, roteiro, legenda, stories, extra=''):
    DAYS[folder] = (titulo, formato, horario, objetivo, arquivos, roteiro, legenda, stories, extra)

day('01-12 Reel - 18 anos de historia', 'Reel: 18 anos de história. A Crewolada não é apenas uma festa.', 'Reel 9:16 (~17s)', '19h', 'Abrir a campanha com peso: autoridade e emoção (18 anos, de 100 para 2.300 pessoas).',
 ['reel_18_anos.mp4: reel pronto, só falta adicionar o áudio', 'capa_reel.png: capa do reel'],
 '''| Tempo | Tela |
|---|---|
| 0–1,7s | **2008.** + fita "Campo Grande · Zona Oeste · RJ" |
| 1,7–3,7s | "Um DJ da igreja + uma pergunta..." |
| 3,7–6,3s | "Por que escolher entre a fé e uma noite boa de música?" |
| 6,3–8,5s | contador ~100 pessoas na primeira noite |
| 8,5–10,7s | contador +2.300 numa noite só |
| 10,7–12,7s | **18 anos depois** |
| 12,7–15,7s | "A Crewolada não é apenas uma festa." / É família. É fé. É pista. |
| 15,7–19s | cartela final com logo, data e link |

**Áudio:** no app do Instagram, escolha um áudio em alta de black music gospel ou um beat de charme com uma batida forte no início. Se tiver fotos ou vídeos antigos (2008–2015), intercale cortes de 0,5s entre as cenas no CapCut: é isso que faz o reel explodir de nostalgia.''',
 f'''18 anos. 🖤✨

Em 2008 um DJ da igreja fez uma pergunta simples: por que a gente precisa escolher entre a fé e uma noite boa de música?

Na primeira noite foram ~100 pessoas, com o local mudando em cima da hora e empréstimo pra pagar o som. Depois vieram noites com mais de 2 mil.

A Crewolada nunca foi só uma festa. É família, é fé, é pista.

E dia 19/12 a gente fecha 2026 junto, no Pré-Réveillon, no Bangu Atlético Clube. 🔥

🎟️ Ingressos: {LINK} (link na bio)
Lotes limitados: quando vira, vira.

Comenta "18" se você já viveu uma Crewolada 👇

{TAGS}''',
 '- Repostar o reel nos stories com a enquete "Você já foi numa Crewolada? SIM / AINDA NÃO"\n- Story "story_link.png" (pasta Stories extras) com o sticker de link')

day('02-12 Reel - POV chegando na Crewolada', 'Reel: POV — você chegando na Crewolada.', 'Reel 9:16 (12–15s), gravado com celular', '19h', 'Fazer a pessoa se imaginar lá. Formato POV é campeão de alcance.',
 ['capa_reel.png', 'overlay_01_POV_titulo.png … overlay_04_pista.png: textos transparentes pra colar no CapCut em cima do vídeo'],
 '''Grave em primeira pessoa (celular na altura do peito, andando). Se não tiver imagem de edições anteriores, grave no próprio Bangu A.C. ou use takes de outros eventos.

| Tempo | Imagem | Overlay |
|---|---|---|
| 0–2s | Chegando na rua do clube, fachada / letreiro | overlay_01_POV_titulo |
| 2–4s | Mão mostrando o celular com o QR Code na portaria | overlay_02_portao |
| 4–7s | Corredor, luz da festa vazando, som abafado aumentando | overlay_03_ouve_o_grave |
| 7–11s | Porta abre, pista cheia, luz, crew dançando (corte no drop da música) | overlay_04_pista |
| 11–14s | Amigos chamando pra câmera "vem!" | overlay_cta_ingressos (Kit geral) |

**Dica de edição:** a transição da porta abrindo PRECISA cair no drop da música. Use o recurso "batida" do CapCut. Termine colando o arquivo `cartela_final_3s_para_colar_no_fim.mp4` (Kit geral).''',
 f'''POV: é 19/12, você chegou na Crewolada e ouviu o grave lá do portão. 🔊🖤

Pré-Réveillon da Crewolada
📅 Sábado, 19/12 · 22h
📍 Bangu Atlético Clube

🎟️ {LINK}

Marca quem vai entrar com você 👇

{TAGS}''',
 '- Enquete: "Quem vai chegar junto? EU / EU E MEU CREW"\n- Repost do reel')

day('03-12 Carrossel - 5 motivos', 'Carrossel: 5 motivos para não ficar de fora.', 'Carrossel 4:5 (7 imagens)', '12h ou 19h', 'Conteúdo salvável e compartilhável que quebra objeções (álcool, fé, ambiente).',
 ['01_capa.png → 07_cta.png: suba nessa ordem'],
 'Postar as 7 imagens na ordem. Música no carrossel: um áudio de charme tranquilo (carrossel com música aparece no feed de Reels também).',
 f'''5 motivos pra você NÃO ficar de fora do Pré-Réveillon da Crewolada 👇

1️⃣ 18 anos de pista, desde 2008
2️⃣ Black music que respeita sua fé: charme, rap, soul, R&B e hip hop gospel
3️⃣ Sem álcool, sem cigarro. Só vibe.
4️⃣ Fé no meio da pista
5️⃣ De volta pra casa: Bangu Atlético Clube

Qual motivo te pegou? Comenta o número 👇
Salva e manda pro teu crew 📲

📅 Sáb, 19/12 · 22h
🎟️ {LINK}

{TAGS}''',
 '- Compartilhar o carrossel nos stories com "qual motivo é o seu?" + enquete com 5 opções (sticker de quiz)',
 '⚠️ Os slides 3 e 4 (sem álcool/cigarro, oração e palavra) seguem o formato histórico da festa. **Confirme que vale para o dia 19/12** antes de postar.')

day('04-12 Reel - Nostalgia melhores momentos', 'Reel nostálgico: melhores momentos de outras edições.', 'Reel 9:16 (15–20s)', '19h', 'Prova social e saudade: quem foi relembra, quem não foi sente FOMO.',
 ['capa_reel.png', 'overlay_quem_viveu_sabe.png (início)', 'overlay_selo_ano_EDITAR.png: carimbo "EDIÇÃO 20__" (edite o ano no CapCut ou peça pra eu gerar com o ano certo)'],
 '''Material: fotos e vídeos de edições antigas (Instagram/Facebook @festacrewolada, celulares do crew, matéria de jornal).

| Tempo | Imagem |
|---|---|
| 0–2s | Overlay "Quem viveu, sabe." sobre a foto mais icônica / pista lotada |
| 2–14s | Cortes rápidos (0,4–0,7s cada) no ritmo da música: pista, DJ Dee na cabine, galera cantando, oração, grupos de amigos. Use o selo com o ano em 2 ou 3 cortes |
| 14–17s | Foto antiga em preto e branco que vira colorida → "19.12 tem mais" |
| 17–20s | cartela_final_3s_para_colar_no_fim.mp4 |

**Áudio:** uma faixa de black music clássica que o público da Crewolada conhece (ou um trend de "throwback").''',
 f'''Quem viveu, sabe. 🥹🖤

Cada foto dessas tem uma história, uma amizade, uma música que marcou.

Dia 19/12 tem capítulo novo. Pré-Réveillon da Crewolada no Bangu Atlético Clube.

Se você aparece em algum desses vídeos, se marca aí 👇

🎟️ {LINK}

{TAGS}''',
 '- Caixinha: "Me manda sua foto de uma Crewolada antiga" (reposte as melhores: conteúdo gerado pelo público é ouro)')

day('05-12 Influenciadores - convites individuais', 'Influenciadores: cada um fazendo seu convite.', 'Reel/Stories gravado por cada influenciador (selfie, 15–25s) + post em Collab', 'cada influenciador no horário de pico dele (normalmente 19–21h)', 'Alcançar públicos novos com a voz de quem eles já seguem.',
 ['overlay_convite_influencer.png: overlay transparente pro influenciador colocar no vídeo', 'ROTEIROS_INFLUENCIADORES.md: os roteiros'],
 'Ver ROTEIROS_INFLUENCIADORES.md nesta pasta.',
 f'''(legenda sugerida pro influenciador)
Dia 19/12 eu tô na Crewolada! 🖤 Pré-Réveillon com black music, louvor e a galera mais bonita do Rio, no Bangu Atlético Clube.
Bora fechar o ano junto? 🎟️ {LINK}
@festacrewolada #Crewolada #PreReveillon #BlackGospel''',
 '- Repostar cada convite no perfil da Crewolada (stories) com "olha quem vai 👀"')

day('06-12 Reel - Qual musica nao pode faltar', 'Reel: qual música não pode faltar na Crewolada?', 'Reel 9:16 (~13s) + stories interativos', '19h', 'Engajamento puro: comentários fazem o algoritmo empurrar o reel.',
 ['reel_qual_musica.mp4: pronto (adicione o áudio)', 'capa_reel.png', 'story_caixinha_musica.png e story_quiz_estilo.png: stories com espaço pra sticker'],
 'Cortes secos nos estilos (Charme, Rap, Soul, R&B, Hip Hop Gospel): coloque um áudio com batida marcada e alinhe cada corte numa batida no editor do Instagram.',
 f'''Qual música NÃO PODE faltar no dia 19? 🎶👇

Charme, rap, soul, R&B, hip hop gospel... comenta a tua!
A mais pedida entra no set do Pré-Réveillon. 🔥

📅 Sáb, 19/12 · 22h · Bangu Atlético Clube
🎟️ {LINK}

{TAGS}''',
 '- Stories com caixinha de pergunta e enquete de estilo (arquivos nesta pasta)\n- Responda as caixinhas em stories durante o dia',
 '⚠️ A tela "a mais pedida entra no set" é uma promessa: combine com o DJ e mostre isso no dia (gera muito conteúdo).')

day('07-12 Video - Convocando os CrewLovers', 'Vídeo convocando os CrewLovers.', 'Reel 9:16: vídeo do DJ Dee falando pra câmera (20–30s) **ou** a versão só com texto já pronta', '19h', 'Conexão direta com a base fiel: ela vira divulgadora.',
 ['video_crewlovers_versao_texto.mp4: versão pronta só com texto (caso não dê pra gravar)', 'capa_reel.png'],
 '''**Roteiro pro DJ Dee gravar (selfie, olhando pra câmera, de preferência na cabine ou com o fone no pescoço):**

> "Alô, CrewLovers! Aqui é o DJ Dee.
> Se você já dançou, cantou, fez amizade ou achou seu crew numa Crewolada... isso aqui é pra você.
> Dia 19 de dezembro a gente volta pra casa: Bangu Atlético Clube, Pré-Réveillon da Crewolada.
> E eu tenho um pedido: traz alguém que nunca foi. Bora mostrar pra essa pessoa o que é uma noite onde fé e pista andam juntas.
> Ingresso no link da bio. Te vejo na pista!"

Coloque legenda automática do CapCut (estilo amarelo/branco, fonte bold) + overlay_logo_canto.png + cartela final.''',
 f'''Alô, CrewLovers! 📣🖤

Esse é um chamado pra quem já viveu uma Crewolada: dia 19/12 tem Pré-Réveillon e a missão é TRAZER ALGUÉM QUE NUNCA FOI.

Marca aqui quem você vai apresentar pra Crewolada 👇

📍 Bangu Atlético Clube · 22h
🎟️ {LINK}

{TAGS}''',
 '- Stories: "CrewLover de carteirinha? Repost esse vídeo" + sticker "Adicione o seu" com o tema "Minha foto numa Crewolada"')

day('08-12 Reel - Aquela Black Music', 'Reel: quando toca aquela Black Music que marcou sua vida.', 'Reel 9:16 (8–12s): trend de reação', '19h', 'Trend de identificação, que gera muito compartilhamento.',
 ['overlay_quando_toca.png', 'overlay_reacao.png', 'capa_reel.png'],
 '''Formato trend: 1 take de alguém (ou um grupo) parado e, quando a música entra, todo mundo reage, canta e dança.

| Tempo | Imagem |
|---|---|
| 0–2s | Pessoa(s) paradas, de costas ou mexendo no celular + overlay_quando_toca |
| 2s | Entra o refrão: viram pra câmera cantando / passinho de charme |
| 4–9s | Crew inteiro cantando junto + overlay_reacao |
| final | cartela final |

Dá pra gravar com a equipe/amigos em qualquer lugar (melhor à noite com uma luz colorida).''',
 f'''Quando toca AQUELA black music que marcou sua vida... 🥹🎶

Qual é a sua? Comenta aí 👇 e marca quem canta junto com você.

Dia 19/12 é noite delas no Pré-Réveillon da Crewolada.
🎟️ {LINK}

{TAGS}''',
 '- Enquete "Charme ou Rap?" e caixinha "qual música te leva de volta no tempo?"')

day('09-12 Video - Historia desde 2008', 'Vídeo com a história da festa desde 2008.', 'Reel 9:16 (~35s): versão longa da história', '19h', 'Conteúdo de marca, que dá orgulho de pertencer e que a galera salva e compartilha.',
 ['video_historia_2008.mp4: pronto (adicione o áudio ou uma narração)', 'capa_reel.png'],
 '''O vídeo pronto conta: o DJ Dee → a ideia → setembro de 2008 (local mudou, empréstimo) → ~100 pessoas → o formato (oração, black music, palavra, pista) → a cada 2 meses / Bangu → ~2.300 no auge → 2026 Tardezinha → **De volta pra casa: Bangu** → cartela.

**Versão turbinada:** grave o DJ Dee narrando o texto abaixo e use como áudio do vídeo (volume da trilha em 20%):

> "Em 2008 eu fiz uma pergunta: por que quem é da igreja tem que escolher entre a fé e uma noite boa de música? Na primeira festa o local mudou dias antes, eu peguei empréstimo pra pagar o som... e vieram umas cem pessoas. Depois virou a cada dois meses, e o Bangu virou nossa casa. Teve noite com mais de duas mil pessoas. Dezoito anos depois, a gente volta pra casa. Dia 19, Pré-Réveillon. Te espero lá."

Se tiver fotos antigas, coloque-as no fundo de cada capítulo (opacidade 40%).''',
 f'''2008 → 2026. A nossa história. 🖤

Tudo começou com um DJ de Campo Grande e uma pergunta: por que escolher entre a fé e uma noite boa de música?

O local mudou dias antes. Teve empréstimo pra pagar o som. Vieram ~100 pessoas. E a noite aconteceu.

Depois vieram as edições a cada dois meses, o Bangu Atlético Clube virou casa e teve noite com mais de 2.300 pessoas.

18 anos depois, a gente volta pra casa. 🏠
Pré-Réveillon · Sáb 19/12 · 22h · Bangu A.C.

🎟️ {LINK}

Salva esse vídeo: ele é de todo mundo que fez parte. 🙌

{TAGS}''',
 '- Stories com "Você estava lá em 20__?" (quiz com os anos)')

day('10-12 Convocacao - Quem vai', 'Convocação: quem vai passar o Pré-Réveillon com a Crewolada?', 'Post 4:5 + Reel curto (~11s) + Story enquete', '12h (post) e 19h (reel)', 'Gerar comentários "EU VOU", que são compromisso público e engajamento.',
 ['post_convocacao.png', 'reel_convocacao.mp4', 'story_eu_vou.png'],
 'Poste o post ao meio-dia e o reel à noite (ou só um dos dois). Responda TODOS os comentários "eu vou" com "te espero na pista 🖤".',
 f'''CONVOCAÇÃO GERAL 📣

Quem vai passar o Pré-Réveillon com a Crewolada?
Comenta "EU VOU" e marca teu crew 👇

📅 Sábado, 19/12 · 22h
📍 Bangu Atlético Clube
🎟️ {LINK}

{TAGS}''',
 '- story_eu_vou.png com enquete "EU VOU! / TÔ PENSANDO" e sticker de link\n- Pra quem votar "tô pensando", mande DM com o link (dá pra ver quem votou)')

day('11-12 Reel - Marque quem vai com voce', 'Reel: marque quem vai com você.', 'Reel 9:16 (~16s) + post "Admit Two" + story', '19h', 'Marcações trazem gente nova pro perfil e viram venda em dupla.',
 ['reel_marque.mp4', 'post_marque_quem_vai.png', 'story_marque.png', 'capa_reel.png'],
 'Reel pronto. O post "Admit Two" (ingresso) pode ser postado junto, em outro horário, ou como story.',
 f'''Marca AQUELE que...
👉 nunca perdeu uma Crewolada
👉 sabe todos os passinhos de charme
👉 canta mais alto que o som
👉 vai te dar carona
👉 ainda não conhece a Crewolada

Marca aí embaixo. Sem desculpa. 😂🖤

📅 19/12 · 22h · Bangu Atlético Clube
🎟️ {LINK}

{TAGS}''',
 '- story_marque.png com sticker de menção\n- Repostar os stories em que marcarem a Crewolada')

day('12-12 Influenciadores - chamada coletiva', 'Influenciadores: chamada coletiva para a festa.', 'Reel em Collab (todos os influenciadores no mesmo vídeo)', '19h', 'Mostrar que "todo mundo vai": prova social máxima.',
 ['overlay_chamada_coletiva.png', 'ROTEIROS_INFLUENCIADORES.md (na pasta 05-12)'],
 '''Cada influenciador grava **uma frase**, na vertical, de dia, com fundo diferente. Edite em sequência, com um corte em cada batida:

1. "Dia 19..."
2. "...tem Pré-Réveillon..."
3. "...da Crewolada!"
4. "No Bangu Atlético Clube."
5. "Black music..."
6. "...louvor..."
7. "...e a melhor galera do Rio."
8. "Eu vou."
9. "Eu vou!"
10. TODOS: "E você?" (ou a última pessoa apontando pra câmera)

Abra com overlay_chamada_coletiva.png e feche com a cartela final. **Publique como Collab** (Instagram → Marcar pessoas → Convidar colaborador) com 2–3 dos influenciadores: o reel aparece no perfil de todos.''',
 f'''Tá todo mundo indo. E você? 👀🖤

Pré-Réveillon da Crewolada
📅 Sáb, 19/12 · 22h
📍 Bangu Atlético Clube
🎟️ {LINK}

Obrigado a cada um que chegou junto nesse vídeo 🙌
{TAGS}''',
 '- Repostar com "a família tá formada"')

day('13-12 Reel - Pista e convite direto', 'Reel com imagens de pista e convite direto.', 'Reel 9:16 (10–15s)', '19h', 'Mostrar a energia da pista e chamar pra compra sem rodeio.',
 ['overlay_pista_chamando.png', 'overlay_cta_final.png', 'capa_reel.png'],
 '''Use as melhores imagens de pista (edições anteriores ou Tardezinha).

| Tempo | Imagem |
|---|---|
| 0–2s | Plano aberto da pista lotada + overlay_pista_chamando |
| 2–9s | Cortes rápidos: pés dançando, mãos pro alto, DJ, luz, grupo cantando |
| 9–13s | Imagem desacelerada (câmera lenta) + overlay_cta_final |
| final | cartela final |''',
 f'''A pista tá te chamando. 🔊🖤

Sábado, 19/12, a partir das 22h, no Bangu Atlético Clube.
Pré-Réveillon da Crewolada: black music, louvor e a sua galera.

Garante o teu agora 👉 {LINK}
(o lote vira sem aviso 👀)

{TAGS}''',
 '- Story "story_ultimos_ingressos.png" se o lote estiver acabando')

day('14-12 Post - Informacoes completas', 'Post: informações completas do evento.', 'Carrossel 4:5 (4 imagens) + Reel "Anota aí" (~14s)', '12h (carrossel) e fixar no perfil', 'Responder todas as dúvidas de uma vez e diminuir DM repetida.',
 ['01_capa.png → 04_como_funciona.png', 'reel_informacoes.mp4'],
 '**Fixe esse carrossel no topo do perfil** até o dia 19. Use o reel à noite ou nos stories.',
 f'''📌 TUDO que você precisa saber sobre o Pré-Réveillon da Crewolada

📅 Sábado, 19 de dezembro
⏰ A partir das 22h
📍 Bangu Atlético Clube, Bangu, Rio de Janeiro

🎟️ Ingressos SÓ no site oficial: {LINK}
💳 Pix ou cartão
📲 Ingresso com QR Code direto no seu WhatsApp e e-mail
📈 Venda por lotes: quando um lote esgota, o preço sobe

🙏 A noite: oração, black music (charme, rap, soul, R&B e hip hop gospel), palavra na pista e vibe limpa, sem álcool e sem cigarro.

Salva esse post e manda no grupo do teu crew! 📲

{TAGS}''',
 '- Destaque (highlight) "PRÉ-RÉVEILLON" no perfil com essas informações em stories',
 '⚠️ Confira antes de postar: preços dos lotes (R$20/25/30 são os padrões do sistema; podem ter sido alterados em /admin/lotes), a regra de álcool/cigarro e se há alguma classificação etária.')

day('15-12 Video - Ja garantiu seu ingresso', 'Vídeo: você já garantiu seu ingresso?', 'Reel 9:16 (~13s) + story enquete', '19h', 'Converter quem está "pensando": urgência de lote.',
 ['reel_ja_garantiu.mp4', 'story_enquete_ja_garantiu.png', 'capa_reel.png'],
 'Reel pronto. À tarde, disparar a enquete nos stories; à noite, o reel.',
 f'''Você já garantiu o seu? 👀

☐ Ainda não
☑ Já garanti

Se você marcou a primeira... corre, que o lote vira sem aviso. 🏃‍♂️💨
Leva 2 minutos: Pix ou cartão, e o QR Code chega no seu WhatsApp.

🎟️ {LINK}
📅 19/12 · 22h · Bangu Atlético Clube

{TAGS}''',
 '- story_enquete_ja_garantiu.png com enquete\n- Mande DM com o link pra quem votar "vou garantir agora"')

for n, folder, nome, extra_story in [
  ('3', '16-12 Contagem - Faltam 3 dias', 'Contagem regressiva: faltam 3 dias.', ''),
  ('2', '17-12 Reel - Faltam 2 dias', 'Reel: faltam 2 dias. Convocação geral.', ''),
  ('1', '18-12 Reel - E amanha', 'Reel: é amanhã! Última chamada.', ''),
]:
    txt = {'3': 'FALTAM 3 DIAS ⏳', '2': 'FALTAM 2 DIAS ⏳ Convocação geral!', '1': 'É AMANHÃ! 🔥 Última chamada.'}[n]
    day(folder, nome, 'Reel (~9s) + post 4:5 + story', '12h (story) e 19h (reel)', 'Urgência crescente.',
        ['reel_*.mp4: reel pronto', 'post_feed_contagem.png', 'story_contagem.png (cole o sticker de link no espaço tracejado)'] + (['capa_reel.png'] if n != '3' else []),
        'Reel pronto: só adicionar o áudio. Use o sticker de **contagem regressiva** do Instagram nos stories (o pessoal ativa o lembrete e é notificado na hora da festa).',
        f'''{txt}

Pré-Réveillon da Crewolada
📅 Sábado, 19/12 · 22h
📍 Bangu Atlético Clube
🎟️ {LINK}

{"Chama o crew todo e marca aqui 👇" if n == "2" else "Garante hoje, que amanhã pode não ter o lote atual 👀" if n == "1" else "Ainda dá tempo, mas o lote tá acabando 👀"}

{TAGS}''',
        '- story_contagem.png + sticker de contagem regressiva (19/12 22h)\n- Repost de quem marcar a Crewolada')

day('19-12 Reel - E HOJE + Stories ao vivo', 'Reel: É HOJE! + Stories durante a preparação e o evento.', 'Reel (~9s) + post + sequência de stories o dia todo', 'Reel às 10h · Stories o dia todo · Post de agradecimento dia 20', 'Lotar a portaria, vender os últimos ingressos e gerar conteúdo pra próxima.',
 ['reel_e_hoje.mp4', 'post_feed_contagem.png', 'story_contagem.png', 'capa_reel.png', 'Stories do dia/: sequência de stories prontos'],
 '''**Roteiro de stories do dia 19/12**

| Hora | Story |
|---|---|
| 09h | `story_bom_dia.png` + reel "É HOJE" repostado |
| 12h | `story_contagem.png` com sticker de contagem regressiva |
| 15h | `story_bastidores.png` → vídeos curtos montando som e luz, passagem de som do DJ |
| 18h | `story_ainda_da_tempo.png` + sticker de link |
| 20h | Vídeo do DJ Dee: "Daqui a 2 horas! Já separei umas pra vocês 👀" |
| 21h30 | `story_portoes.png`: "QR Code na mão" |
| 22h+ | `story_ao_vivo.png` e depois vídeos reais (oração, pista, refrão que todo mundo canta). **Repostar tudo em que marcarem @festacrewolada** |
| Dia 20 | `story_obrigado.png` + caixinha "o que foi melhor?" |

**Equipe de conteúdo no evento (muito importante):** escale 1 pessoa só pra filmar. Lista de takes: chegada do público, fila, QR sendo lido, abertura com oração, primeira música, pista do alto, refrão em coro, palavra, DJ Dee na cabine, grupos de amigos, contagem/brinde final. Grave **vertical**, 5–10s cada. Esse material vira os reels do próximo evento.''',
 f'''É HOJE! 🔥🖤

Pré-Réveillon da Crewolada
⏰ 22h
📍 Bangu Atlético Clube

Ainda não garantiu? Corre: {LINK}
Deixa o QR Code aberto no celular e chega cedo.

Nos vemos na pista. 🙌

{TAGS}''',
 'Ver tabela acima.')

KIT = '''# Kit geral: overlays para qualquer vídeo

- **cartela_final_3s_para_colar_no_fim.mp4**: cola no fim de QUALQUER reel gravado (logo + data + link).
- **overlay_rodape_evento.png**: faixa dourada com data, local e link (PNG transparente).
- **overlay_logo_canto.png**: logo no canto superior direito.
- **overlay_cta_ingressos.png**: caixa "Garante o teu" com o link.

Como usar no CapCut: *Sobreposição → Adicionar → escolha o PNG*, depois estique até ocupar a tela inteira (os PNGs já têm 1080x1920, é só ajustar ao quadro).
'''

STORIES_EXTRA = '''# Stories extras (use sempre que acontecer)

- **story_lote_virou.png**: quando um lote esgotar. Escreva o número do lote e o novo preço com a ferramenta de texto do Instagram em cima dos espaços "__".
- **story_ultimos_ingressos.png**: quando faltar pouco pro lote virar (o site mostra quantos restam).
- **story_link.png**: story "coringa" com o sticker de link. Poste 1x por dia.

Dica: crie um **Destaque "PRÉ-RÉVEILLON"** no perfil com esses stories e o carrossel de informações.
'''

INFLU = f'''# Roteiros para influenciadores

**Como enviar:** mande este arquivo + `overlay_convite_influencer.png` + o flyer + o link {LINK} por WhatsApp para cada influenciador.

## Briefing rápido (cole no WhatsApp)
> Oi! Dia 19/12 tem o **Pré-Réveillon da Crewolada** no Bangu Atlético Clube, às 22h. São 18 anos de festa de black music cristã: charme, rap, soul, R&B e hip hop gospel, com oração e palavra no meio da pista, sem álcool. Queria muito você convidando teu público!
> • Vídeo selfie de 15 a 25s, vertical, olhando pra câmera, com a tua cara e o teu jeito de falar
> • Marcar **@festacrewolada** e colocar o link **{LINK}** no sticker de link
> • Se puder, publica como **Collab** com a gente
> • Data de postagem: **05/12** (convite individual) e **12/12** (vídeo coletivo, uma frase só)

## Versão 1: Convite direto (15s)
> "Ei, você que me acompanha! Dia 19 de dezembro eu vou estar no Pré-Réveillon da **Crewolada**, no Bangu Atlético Clube. É black music, é louvor, é pista cheia e é Deus no centro. Bora fechar o ano comigo? O ingresso tá no link, mas corre que vai por lote!"

## Versão 2: Storytelling (25s)
> "Deixa eu te contar uma coisa: a Crewolada existe desde 2008. Foi uma das primeiras festas onde eu vi que dá pra amar Jesus e amar dançar sem ter que esconder nenhum dos dois. Esse ano é Pré-Réveillon, dia 19 de dezembro, no Bangu. E eu vou. Te espero lá. Link aqui!"

## Versão 3: Desafio (20s, pra quem dança)
> Grava 5s dançando um passinho de charme e depois fala: "Esse passinho eu vou mostrar ao vivo dia 19 no Pré-Réveillon da Crewolada, no Bangu. Quero ver você lá fazendo melhor. Link aqui! Marca quem dança mais que você."

## Versão 4: Para pastores, líderes de jovens e ministérios
> "Galera do jovens! Dia 19 tem Pré-Réveillon da Crewolada no Bangu Atlético Clube, um ambiente cristão, sem álcool, com louvor e muita black music. Bora levar o grupo inteiro? Fala comigo que a gente organiza a ida junto. Ingressos no link."

## 12/12: Chamada coletiva (cada pessoa grava UMA frase)
Distribua as frases: "Dia 19..." · "...tem Pré-Réveillon..." · "...da Crewolada!" · "No Bangu Atlético Clube." · "Black music..." · "...louvor..." · "...e a melhor galera do Rio." · "Eu vou." · "Eu vou!" · "E você?"
Gravar na vertical, de dia, com luz de frente, sem música no fundo (a música entra na edição).
'''

GUIA = f'''# Campanha Pré-Réveillon Crewolada: 19/12/2026

**Evento:** Pré-Réveillon Crewolada · **Sábado, 19/12/2026, 22h** · Bangu Atlético Clube, Rio de Janeiro/RJ
**Ingressos:** {LINK} · Lotes padrão do sistema: 1º R$20 (100) · 2º R$25 (100) · 3º R$30 (800), confira em /admin/lotes.

## Identidade visual
Streetwear: **preto, dourado e off-white**, com magenta de destaque (vem dos óculos do mascote). Fontes: Anton (títulos), Permanent Marker (frases "escritas à mão"), Archivo Black (etiquetas), DM Sans (texto). Elementos: fita adesiva, texto vazado, faixa-letreiro com data e local, grão de filme e grid.
Tom de voz: gíria carioca leve ("bora", "crew", "pista", "chega junto", "sem desculpa"), sempre com respeito à fé: Deus no centro, sem piada com coisa sagrada.

## O que tem em cada pasta
Cada pasta de dia tem o **ROTEIRO_E_LEGENDA.md** (roteiro, legenda pronta pra copiar, stories do dia) e os arquivos daquele dia.

| Data | Conteúdo | O que já está PRONTO | O que precisa gravar |
|---|---|---|---|
| 01/12 | Reel 18 anos | ✅ Reel animado + capa | só adicionar o áudio |
| 02/12 | Reel POV | Capa + 4 overlays | gravar a chegada (roteiro) |
| 03/12 | Carrossel 5 motivos | ✅ 7 artes | — |
| 04/12 | Reel nostálgico | Capa + overlays | juntar fotos/vídeos antigos |
| 05/12 | Influenciadores | Roteiros + overlay | influenciadores gravam |
| 06/12 | Qual música | ✅ Reel + capa + 2 stories | — |
| 07/12 | CrewLovers | ✅ Versão texto + roteiro pro DJ Dee | (opcional) DJ Dee gravar |
| 08/12 | Aquela black music | Capa + overlays | gravar trend de reação |
| 09/12 | História desde 2008 | ✅ Vídeo de 35s + capa | (opcional) narração |
| 10/12 | Convocação | ✅ Post + reel + story | — |
| 11/12 | Marque quem vai | ✅ Reel + post + story + capa | — |
| 12/12 | Chamada coletiva | Roteiro + overlay | influenciadores gravam |
| 13/12 | Pista + convite | Capa + overlays | editar imagens de pista |
| 14/12 | Informações completas | ✅ Carrossel 4 artes + reel | — |
| 15/12 | Já garantiu? | ✅ Reel + story + capa | — |
| 16/12 | Faltam 3 dias | ✅ Reel + post + story | — |
| 17/12 | Faltam 2 dias | ✅ Reel + post + story + capa | — |
| 18/12 | É amanhã | ✅ Reel + post + story + capa | — |
| 19/12 | É HOJE | ✅ Reel + post + 7 stories + plano do dia | filmar o evento |

**Sobre o áudio:** os reels saem sem música de propósito. Adicione um **áudio em alta** direto no app do Instagram: isso dá alcance e evita bloqueio por direitos autorais.

## Rotina diária (todo dia da campanha)
1. **12h:** 2 a 4 stories (enquete, caixinha, repost)
2. **19h:** post/reel principal do dia (horário de pico do público jovem do RJ; confira em *Insights → Público*)
3. Até as 22h: responder **todos** os comentários e DMs na primeira hora (o algoritmo premia isso)
4. Toda vez que um lote virar: `story_lote_virou.png`

## Dicas extras pra fazer o dia 19 bombar
1. **Fixe 3 posts no perfil:** carrossel de informações (14/12), reel 18 anos e reel da história.
2. **Impulsione 2 reels** (R$ 15–30/dia cada) para a região: Bangu, Campo Grande, Realengo, Santa Cruz, Padre Miguel e Zona Oeste num raio de 15 km, idade de 16 a 35 anos, interesses gospel/black music/hip hop. Os melhores candidatos são o reel 18 anos e o "Já garantiu?".
3. **WhatsApp é onde se vende:** crie uma **lista de transmissão / Comunidade "CrewLovers"** e mande o flyer + link nos dias 01, 10, 15, 18 e 19. O painel do site (/admin/mensagens) já dispara lembretes automáticos para quem comprou: use as **campanhas agendadas** pra mandar "traz um amigo".
4. **Use a página crewolada.com/foto** ("Eu vou"): peça pra quem comprou postar a foto com a moldura e marcar @festacrewolada, e reposte tudo. Prova social gratuita.
5. **Igrejas e grupos de jovens:** mande a "Versão 4" do roteiro de influenciadores para líderes de jovens da Zona Oeste. Um líder fechando 15–20 ingressos pro grupo vale mais que muitos posts.
6. **Sticker de contagem regressiva** nos stories desde o dia 10: quem ativa o lembrete recebe notificação na hora.
7. **Destaque "PRÉ-RÉVEILLON"** no perfil com informações, lotes e repost de quem confirmou.
8. **Sorteio relâmpago (opcional):** "comenta marcando 2 amigos e concorre a 1 ingresso". Faça entre os dias 08 e 12, quando ainda dá tempo de quem perder comprar.
9. **Filme o dia 19 inteiro** (ver o plano na pasta 19-12). Esse material faz a próxima campanha muito mais forte.
10. **Facebook:** compartilhe tudo também na página facebook.com/festacrewolada e nos grupos de bairro da Zona Oeste (o público mais velho, que viveu 2008–2015, está lá).

## Pontos a confirmar antes de publicar
- Preços e quantidades atuais dos lotes (padrão: R$20 / R$25 / R$30).
- Se a regra "sem álcool e sem cigarro" e o formato com oração e palavra valem para essa edição.
- Classificação etária, se houver (não coloquei em nenhuma arte).
- A promessa "a música mais pedida entra no set" (reel 06/12) precisa ser cumprida.

## Fontes da história usada nas peças
Página "Nossa história" do site (crewolada.com/sobre), baseada na reportagem do portal Guiame (dez/2015) e nos materiais das edições. O baile no Bangu Atlético Clube também aparece num artigo acadêmico da revista Ponto Urbe (USP).
'''

for folder, (titulo, formato, horario, objetivo, arquivos, roteiro, legenda, stories, extra) in DAYS.items():
    d = os.path.join(OUT, folder)
    os.makedirs(d, exist_ok=True)
    data = folder[:5].replace('-', '/')
    md = f'''# {data}: {titulo}

**Formato:** {formato}
**Horário sugerido:** {horario}
**Objetivo:** {objetivo}

## Arquivos desta pasta
''' + '\n'.join(f'- {a}' for a in arquivos) + f'''

## Roteiro / como montar
{roteiro}

## Legenda (copiar e colar)
```
{legenda}
```

## Stories do dia
{stories}
''' + (f'\n## Atenção\n{extra}\n' if extra else '')
    open(os.path.join(d, 'ROTEIRO_E_LEGENDA.md'), 'w').write(md)

open(os.path.join(OUT, '05-12 Influenciadores - convites individuais', 'ROTEIROS_INFLUENCIADORES.md'), 'w').write(INFLU)
open(os.path.join(OUT, 'Kit geral - overlays para qualquer video', 'COMO_USAR.md'), 'w').write(KIT)
open(os.path.join(OUT, 'Stories extras - usar durante a campanha', 'COMO_USAR.md'), 'w').write(STORIES_EXTRA)
open(os.path.join(OUT, '00 - LEIA PRIMEIRO - GUIA DA CAMPANHA.md'), 'w').write(GUIA)
print('docs ok', len(DAYS))
