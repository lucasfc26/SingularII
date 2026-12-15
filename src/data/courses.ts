import type { Course } from '@/types';
import { daysAgo } from '@/utils/format';
import { IMG, VIDEO } from './images';

/** Demo courses (Cursos). Authors: u2 (administrador) and u3 (editora). */
export const courses: Course[] = [
  {
    id: 'course-astronomia-observacional',
    slug: 'introducao-a-astronomia-observacional',
    title: 'Introdução à astronomia observacional',
    summary: 'Do olho nu ao telescópio: como se orientar no céu, medir brilho e cor das estrelas e planejar uma noite de observação.',
    description:
      'Curso introdutório para quem quer começar a observar o céu com método. Não é preciso ter telescópio: as primeiras aulas usam só os olhos e um aplicativo de mapa celeste.\n\nAo final, você faz uma prova com questões de múltipla escolha e uma resposta por extenso, corrigida pela equipe. Com nota mínima de 70, o certificado é emitido automaticamente.',
    cover: IMG.milkyWay,
    tags: ['astronomia', 'observação', 'iniciantes'],
    instructors: ['Equipe SingularII', 'Planetário Rubens de Azevedo'],
    workloadHours: 4,
    passingScore: 70,
    certificateEnabled: true,
    status: 'published',
    lessons: [
      {
        id: 'les-ao-1',
        title: 'A esfera celeste e as coordenadas',
        content:
          'Para localizar qualquer objeto no céu usamos a esfera celeste: uma esfera imaginária, centrada na Terra, onde projetamos as estrelas.\n\nNo sistema horizontal, a posição é dada por altura (ângulo acima do horizonte) e azimute (direção a partir do norte). É intuitivo, mas muda a cada minuto por causa da rotação da Terra.\n\nNo sistema equatorial, usamos ascensão reta e declinação, que são fixas para cada estrela. É o sistema dos catálogos e das montagens equatoriais.\n\nAtividade: abra um mapa celeste para a sua cidade e anote altura e azimute de três estrelas brilhantes às 20h e às 22h. O que mudou?',
        videos: [VIDEO.starlight.src],
        minutes: 6,
      },
      {
        id: 'les-ao-2',
        title: 'Magnitudes: medindo o brilho das estrelas',
        content:
          'A escala de magnitudes vem de Hiparco e é invertida: quanto menor o número, mais brilhante o objeto. Uma diferença de 5 magnitudes corresponde a um fator 100 no fluxo de luz.\n\nA magnitude aparente depende da distância; a magnitude absoluta é o brilho que a estrela teria a 10 parsecs. A diferença entre as duas (módulo de distância) permite estimar distâncias.\n\nEm um céu urbano típico enxergamos até magnitude 3 ou 4; em um céu escuro, até 6,5.',
        videos: [],
        minutes: 5,
      },
      {
        id: 'les-ao-3',
        title: 'Cor e temperatura: o diagrama HR',
        content:
          'A cor de uma estrela revela a temperatura da sua superfície: estrelas azuladas passam de 10 000 K, o Sol tem cerca de 5 800 K e as avermelhadas ficam abaixo de 3 500 K.\n\nO diagrama de Hertzsprung–Russell relaciona luminosidade e temperatura. A maioria das estrelas fica na sequência principal, queimando hidrogênio no núcleo. Gigantes vermelhas e anãs brancas ocupam outras regiões e contam a história da evolução estelar.',
        videos: [VIDEO.supernova.src],
        minutes: 7,
      },
      {
        id: 'les-ao-4',
        title: 'Planejando uma noite de observação',
        content:
          'Antes de sair: confira a fase da Lua (Lua cheia apaga objetos fracos), a previsão de nuvens e o horário em que os alvos estão mais altos.\n\nNo local: dê 20 minutos para os olhos se adaptarem ao escuro e use lanterna com luz vermelha. Comece pelos objetos brilhantes (planetas, aglomerados abertos) e anote tudo: data, hora, instrumento e o que viu.\n\nUm bom caderno de observação vale mais do que um telescópio caro.',
        videos: [],
        minutes: 5,
      },
    ],
    exam: [
      { id: 'q-ao-1', kind: 'choice', prompt: 'Qual par de coordenadas permanece fixo para uma estrela ao longo da noite?', options: ['Altura e azimute', 'Ascensão reta e declinação', 'Altura e declinação', 'Azimute e ascensão reta'], correct: 1, points: 2 },
      { id: 'q-ao-2', kind: 'choice', prompt: 'Uma estrela de magnitude 1 em relação a uma de magnitude 6 é…', options: ['5 vezes mais fraca', '5 vezes mais brilhante', '100 vezes mais brilhante', '100 vezes mais fraca'], correct: 2, points: 2 },
      { id: 'q-ao-3', kind: 'choice', prompt: 'Uma estrela azulada, em comparação com o Sol, é…', options: ['Mais fria', 'Mais quente', 'Da mesma temperatura', 'Necessariamente mais próxima'], correct: 1, points: 2 },
      { id: 'q-ao-4', kind: 'choice', prompt: 'Qual destas condições mais atrapalha a observação de galáxias e nebulosas?', options: ['Lua nova', 'Lua cheia', 'Céu sem nuvens', 'Adaptação ao escuro'], correct: 1, points: 2 },
      { id: 'q-ao-5', kind: 'text', prompt: 'Descreva como você planejaria uma noite de observação na sua cidade: que alvos escolheria, em que horário e que cuidados tomaria.', guidance: 'Espera-se: checar fase da Lua e nuvens; escolher alvos altos no céu no horário; adaptação ao escuro e luz vermelha; anotações.', points: 2 },
    ],
    createdById: 'u3',
    createdAt: daysAgo(20),
    updatedAt: daysAgo(20),
  },
  {
    id: 'course-relatividade',
    slug: 'relatividade-sem-misterio',
    title: 'Relatividade sem mistério',
    summary: 'As ideias centrais da relatividade restrita e geral com pouca matemática: tempo, espaço, gravidade e buracos negros.',
    description:
      'Um passeio conceitual pela física de Einstein. Cada aula traz um texto curto e um vídeo de simulação da NASA.\n\nA prova é toda de múltipla escolha e corrigida na hora: com 60% de acertos você é aprovado e recebe o certificado.',
    cover: IMG.behemoth,
    tags: ['relatividade', 'buracos negros', 'física moderna'],
    instructors: ['Departamento de Física — UFC'],
    workloadHours: 3,
    passingScore: 60,
    certificateEnabled: true,
    status: 'published',
    lessons: [
      {
        id: 'les-rel-1',
        title: 'A velocidade da luz é a mesma para todos',
        content:
          'O ponto de partida da relatividade restrita é experimental: a luz no vácuo tem a mesma velocidade, cerca de 300 000 km/s, para qualquer observador, esteja ele parado ou em movimento.\n\nPara que isso seja verdade, tempo e espaço precisam se ajustar. Relógios em movimento andam mais devagar (dilatação do tempo) e réguas em movimento ficam mais curtas na direção do movimento (contração do espaço).',
        videos: [],
        minutes: 5,
      },
      {
        id: 'les-rel-2',
        title: 'Gravidade é geometria',
        content:
          'Na relatividade geral, massa e energia curvam o espaço-tempo, e os corpos seguem as trajetórias "mais retas" possíveis nessa geometria curva. O que chamamos de força da gravidade é o efeito dessa curvatura.\n\nPrevisões confirmadas: o desvio da luz por estrelas e galáxias (lentes gravitacionais), o atraso dos relógios perto de massas (essencial para o GPS) e as ondas gravitacionais.',
        videos: [VIDEO.starlight.src],
        minutes: 6,
      },
      {
        id: 'les-rel-3',
        title: 'Buracos negros',
        content:
          'Quando muita massa se concentra em uma região pequena, a curvatura fica tão grande que nem a luz escapa: forma-se um horizonte de eventos.\n\nO que vemos de um buraco negro é sua sombra, cercada pelo anel de fótons e pelo disco de acreção, cuja luz é desviada e intensificada de um lado pelo movimento do gás (efeito Doppler relativístico).',
        videos: [VIDEO.smbh.src],
        minutes: 6,
      },
    ],
    exam: [
      { id: 'q-rel-1', kind: 'choice', prompt: 'Segundo a relatividade restrita, a velocidade da luz no vácuo…', options: ['Depende da velocidade da fonte', 'É a mesma para todos os observadores', 'Aumenta perto de massas', 'É infinita'], correct: 1, points: 1 },
      { id: 'q-rel-2', kind: 'choice', prompt: 'Um relógio em movimento rápido em relação a você…', options: ['Adianta', 'Atrasa (anda mais devagar)', 'Não muda', 'Para completamente'], correct: 1, points: 1 },
      { id: 'q-rel-3', kind: 'choice', prompt: 'Na relatividade geral, a gravidade é descrita como…', options: ['Uma força instantânea à distância', 'A curvatura do espaço-tempo', 'Um efeito magnético', 'Uma ilusão de ótica'], correct: 1, points: 1 },
      { id: 'q-rel-4', kind: 'choice', prompt: 'Qual tecnologia do dia a dia precisa de correções relativísticas?', options: ['Forno de micro-ondas', 'GPS', 'Lâmpada LED', 'Bússola'], correct: 1, points: 1 },
      { id: 'q-rel-5', kind: 'choice', prompt: 'O horizonte de eventos de um buraco negro é…', options: ['A superfície sólida do buraco negro', 'O limite de onde nem a luz escapa', 'O disco de gás ao redor', 'O jato de partículas'], correct: 1, points: 1 },
    ],
    createdById: 'u2',
    createdAt: daysAgo(9),
    updatedAt: daysAgo(9),
  },
  {
    id: 'course-python-astro',
    slug: 'python-para-dados-astronomicos',
    title: 'Python para dados astronômicos',
    summary: 'Primeiros passos com NumPy, Matplotlib e Astropy para ler catálogos, fazer gráficos e converter unidades.',
    description:
      'Curso prático e curto para estudantes de graduação que vão trabalhar com dados em iniciação científica. Cada aula traz o código para você reproduzir no seu computador ou no Google Colab.\n\nEste curso não tem prova: ao concluir todas as aulas, o certificado é emitido automaticamente.',
    cover: IMG.jwstFirst1,
    tags: ['python', 'análise de dados', 'astropy'],
    instructors: ['Grupo de Cosmologia — UFC'],
    workloadHours: null,
    passingScore: 70,
    certificateEnabled: true,
    status: 'published',
    lessons: [
      {
        id: 'les-py-1',
        title: 'Arrays com NumPy',
        content:
          'NumPy guarda números em arrays e faz contas com todos de uma vez, sem laços.\n\nimport numpy as np\nmag = np.array([4.2, 5.1, 3.8, 6.0])\nfluxo = 10 ** (-0.4 * mag)\nprint(fluxo / fluxo.max())\n\nExercício: calcule a razão de fluxo entre a estrela mais brilhante e a mais fraca da lista.',
        videos: [],
        minutes: 8,
      },
      {
        id: 'les-py-2',
        title: 'Gráficos com Matplotlib',
        content:
          'Um diagrama cor–magnitude é só um gráfico de dispersão com o eixo y invertido:\n\nimport matplotlib.pyplot as plt\nplt.scatter(cor, mag, s=4)\nplt.gca().invert_yaxis()\nplt.xlabel("B − V"); plt.ylabel("V")\nplt.show()\n\nSempre rotule os eixos com grandezas e unidades.',
        videos: [],
        minutes: 8,
      },
      {
        id: 'les-py-3',
        title: 'Unidades e coordenadas com Astropy',
        content:
          'O Astropy carrega unidades junto com os números e evita erros de conversão:\n\nfrom astropy import units as u\nfrom astropy.coordinates import SkyCoord\nd = (4.24 * u.lyr).to(u.pc)\nc = SkyCoord(ra=10.68 * u.deg, dec=41.27 * u.deg)\nprint(d, c.galactic)\n\nExercício: converta a distância de Andrômeda (2,5 milhões de anos-luz) para quiloparsecs.',
        videos: [],
        minutes: 8,
      },
    ],
    exam: [],
    createdById: 'u3',
    createdAt: daysAgo(4),
    updatedAt: daysAgo(4),
  },
];
