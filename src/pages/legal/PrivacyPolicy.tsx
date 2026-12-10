import { Link } from 'react-router-dom';
import { LegalPage, LegalTable } from '@/components/legal/LegalPage';
import { Button } from '@/components/ui/Button';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { INSTITUTION } from '@/data/institution';
import { openConsentPreferences } from '@/utils/consent';

export const PRIVACY_UPDATED_AT = '10 de dezembro de 2026';

/** Política de privacidade (LGPD — Lei nº 13.709/2018), written from what the platform actually does. */
export default function PrivacyPolicy() {
  const { settings, email } = useSiteSettings();
  const privacy = email('privacy');
  const site = settings.name || 'SingularII';
  const mail = <a href={`mailto:${privacy}`}>{privacy}</a>;

  return (
    <LegalPage
      eyebrow="Documento"
      title="Política de privacidade"
      updatedAt={PRIVACY_UPDATED_AT}
      intro={`Como o ${site} coleta, usa, guarda e protege os seus dados pessoais, de acordo com a Lei Geral de Proteção de Dados (LGPD — Lei nº 13.709/2018).`}
      sections={[
        {
          id: 'quem-somos',
          title: 'Quem somos',
          body: (
            <>
              <p>O {site} é um observatório digital de divulgação científica ligado ao {INSTITUTION.sector} da {INSTITUTION.name} ({INSTITUTION.shortName}), em {INSTITUTION.city}/{INSTITUTION.state}. Para os fins da LGPD, o {site} é o controlador dos dados tratados nesta plataforma.</p>
              <p>Esta política vale para o site, para o painel da equipe e para os e-mails que enviamos (confirmações, recuperação de senha, inscrições em eventos e newsletter). Dúvidas e pedidos sobre dados pessoais: {mail}.</p>
            </>
          ),
        },
        {
          id: 'dados',
          title: 'Quais dados coletamos e por quê',
          body: (
            <>
              <p>Coletamos só o necessário para cada função. Você pode ler artigos, notícias e eventos sem criar conta.</p>
              <LegalTable
                head={['Quando', 'Dados', 'Para quê', 'Base legal (LGPD)']}
                rows={[
                  ['Criar conta', 'Nome, e-mail, senha (guardada cifrada), interesses opcionais', 'Identificar você, permitir login, recuperar a senha e personalizar recomendações', 'Execução do serviço que você pediu (art. 7º, V)'],
                  ['Completar o perfil', 'Foto e demais dados que você escolher informar', 'Exibir seu perfil e seus comentários', 'Execução do serviço (art. 7º, V)'],
                  ['Inscrever-se em evento', 'Nome, e-mail e, depois do evento, presença', 'Confirmar a vaga, enviar lembretes e o link de transmissão, emitir certificado', 'Execução do serviço (art. 7º, V)'],
                  ['Receber certificado', 'Nome, evento, carga horária e código de verificação', 'Emitir o certificado e permitir que terceiros confirmem a autenticidade', 'Execução do serviço (art. 7º, V)'],
                  ['Assinar a newsletter', 'E-mail e data da inscrição', 'Enviar as edições; cada e-mail tem um link para cancelar', 'Consentimento (art. 7º, I)'],
                  ['Comentar', 'Texto do comentário, data, seu nome e foto', 'Publicar o comentário e moderar a conversa', 'Execução do serviço (art. 7º, V)'],
                  ['Usar o site', 'Endereço IP e dados técnicos da requisição', 'Segurança (limite de tentativas de login e de envio), prevenção de abuso e contagem de visualizações sem repetição', 'Legítimo interesse (art. 7º, IX)'],
                ]}
              />
              <p>Não usamos seus dados para publicidade, não traçamos perfis comerciais e não vendemos nem alugamos dados pessoais.</p>
            </>
          ),
        },
        {
          id: 'publico',
          title: 'O que fica público',
          body: (
            <ul>
              <li><strong>Comentários:</strong> o texto, a data, seu nome e sua foto aparecem para todos. Seu e-mail nunca é exibido.</li>
              <li><strong>Perfis de autores e palestrantes</strong> (página /perfis): nome, foto, biografia e links cadastrados pela equipe. O e-mail de contato do perfil não é exibido.</li>
              <li><strong>Certificados:</strong> quem tiver o código de verificação vê o nome do participante, o evento, a data e a carga horária. E-mail e identificadores internos não são exibidos.</li>
            </ul>
          ),
        },
        {
          id: 'cookies',
          title: 'Cookies e armazenamento no navegador',
          body: (
            <>
              <p>O {site} <strong>não usa cookies de publicidade nem ferramentas de rastreamento de terceiros</strong>, e as fontes do site são servidas pelo próprio site. Guardamos poucas informações no armazenamento local do navegador (<em>localStorage</em> e <em>sessionStorage</em>, que funcionam como cookies), separadas em três grupos:</p>
              <LegalTable
                head={['Grupo', 'O que guarda', 'Duração', 'Pode recusar?']}
                rows={[
                  ['Necessários', 'Sessão de login (singularii:token, horizonte:session:v4), sua escolha sobre cookies (singularii:consent) e se a animação de abertura já foi exibida (horizonte:booted)', 'Até você sair da conta ou limpar o navegador; a animação vale só para a aba aberta', 'Não: sem eles o login não funciona'],
                  ['Preferências', 'Tema claro ou escuro (horizonte:theme)', 'Até você mudar a escolha ou limpar o navegador', 'Sim'],
                  ['Estatísticas', 'Nada fica no navegador. Com a sua permissão, o site avisa o servidor quando você abre um artigo, notícia ou evento, para contar visualizações de forma anônima e agregada por dia', 'O servidor lembra o IP por 30 minutos, só na memória, para não contar a mesma visita duas vezes', 'Sim'],
                ]}
              />
              <p>Os grupos opcionais ficam desligados até você escolher. Ao recusar um grupo depois de aceitá-lo, apagamos o que ele tinha guardado.</p>
              <Button size="sm" variant="secondary" onClick={openConsentPreferences}>Abrir preferências de cookies</Button>
              <p><strong>Imagens de terceiros:</strong> muitas imagens vêm da NASA Image and Video Library (images-assets.nasa.gov). Ao carregar essas imagens, seu navegador se conecta aos servidores da NASA, que recebem seu endereço IP como em qualquer acesso à internet. Links externos (transmissões, fontes de notícias, redes sociais) seguem as políticas de cada serviço.</p>
            </>
          ),
        },
        {
          id: 'compartilhamento',
          title: 'Com quem compartilhamos',
          body: (
            <>
              <p>Seus dados só são compartilhados quando necessário para o serviço funcionar:</p>
              <ul>
                <li><strong>Infraestrutura:</strong> o provedor que hospeda o site e o banco de dados, e o provedor de envio de e-mails (SMTP), que recebe o endereço e o conteúdo de cada mensagem só para entregá-la.</li>
                <li><strong>Organização dos eventos:</strong> a equipe responsável por um evento vê a lista de inscritos (nome, e-mail e presença) para organizar o evento e emitir certificados.</li>
                <li><strong>Autoridades:</strong> quando houver obrigação legal ou ordem judicial.</li>
              </ul>
              <p>Dentro da equipe, cada pessoa só acessa as áreas do painel liberadas para o seu papel.</p>
            </>
          ),
        },
        {
          id: 'retencao',
          title: 'Por quanto tempo guardamos',
          body: (
            <ul>
              <li><strong>Conta e perfil:</strong> enquanto a conta existir. Você pode pedir a exclusão a qualquer momento.</li>
              <li><strong>Inscrições e certificados:</strong> mantidos depois do evento para que você possa emitir o certificado e para que ele continue verificável. Você pode pedir a exclusão, sabendo que o certificado deixará de ser verificável.</li>
              <li><strong>Newsletter:</strong> até você cancelar a inscrição pelo link do e-mail ou pedir a remoção.</li>
              <li><strong>Comentários:</strong> até você ou a moderação excluí-los.</li>
              <li><strong>Códigos de confirmação e senhas temporárias:</strong> expiram em 30 e 60 minutos e deixam de valer depois de usados.</li>
              <li><strong>Endereço IP:</strong> guardado só na memória do servidor, por até 30 minutos (contagem de visualizações) ou 15 minutos (limite de tentativas), sem gravação em banco de dados.</li>
            </ul>
          ),
        },
        {
          id: 'seguranca',
          title: 'Como protegemos seus dados',
          body: (
            <ul>
              <li>Senhas, códigos de confirmação e senhas temporárias são guardados cifrados (bcrypt), nunca em texto puro.</li>
              <li>O acesso ao painel exige login e é limitado por papel (administração, edição, colaboração).</li>
              <li>Tentativas repetidas de login, cadastro e envio são limitadas para dificultar ataques.</li>
              <li>Em produção, o site deve funcionar só com conexão cifrada (HTTPS).</li>
            </ul>
          ),
        },
        {
          id: 'direitos',
          title: 'Seus direitos',
          body: (
            <>
              <p>Pela LGPD (art. 18), você pode pedir a qualquer momento:</p>
              <ul>
                <li>confirmação de que tratamos seus dados e acesso a eles;</li>
                <li>correção de dados incompletos, inexatos ou desatualizados;</li>
                <li>anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade com a lei;</li>
                <li>portabilidade dos dados;</li>
                <li>eliminação dos dados tratados com o seu consentimento, e informação sobre as consequências de não consentir;</li>
                <li>informação sobre com quem compartilhamos seus dados;</li>
                <li>revogação do consentimento (newsletter e cookies opcionais).</li>
              </ul>
              <p>Muita coisa você mesmo faz em <Link to="/perfil">Meu perfil</Link> (nome, foto, senha) e nos links de cancelamento da newsletter. Para os demais pedidos, escreva para {mail}. Respondemos em até 15 dias. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>
            </>
          ),
        },
        {
          id: 'menores',
          title: 'Crianças e adolescentes',
          body: <p>O conteúdo é aberto a todas as idades. Para criar conta, se inscrever em eventos ou comentar, menores de 18 anos devem ter autorização dos pais ou responsáveis, e menores de 12 anos precisam que um responsável faça o cadastro por eles.</p>,
        },
        {
          id: 'alteracoes',
          title: 'Alterações desta política',
          body: <p>Podemos atualizar esta política quando o site mudar. A data no topo indica a última versão. Se a mudança afetar o uso dos seus dados ou os grupos de cookies, avisaremos no site e pediremos sua escolha de novo quando necessário.</p>,
        },
        {
          id: 'contato',
          title: 'Contato e encarregado',
          body: <p>O encarregado pelo tratamento de dados pessoais (art. 41 da LGPD) atende pelo e-mail {mail}. Veja também os <Link to="/termos">Termos de uso</Link>.</p>,
        },
      ]}
    />
  );
}
