import { Link } from 'react-router-dom';
import { LegalPage } from '@/components/legal/LegalPage';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { INSTITUTION } from '@/data/institution';

export const TERMS_UPDATED_AT = '10 de dezembro de 2026';

/** Termos de uso da plataforma. */
export default function TermsOfUse() {
  const { settings, email } = useSiteSettings();
  const site = settings.name || 'SingularII';
  const contact = email('contact');
  const mail = <a href={`mailto:${contact}`}>{contact}</a>;

  return (
    <LegalPage
      eyebrow="Documento"
      title="Termos de uso"
      updatedAt={TERMS_UPDATED_AT}
      intro={`Regras para usar o ${site}: leitura, conta, comentários, eventos, certificados e newsletter.`}
      sections={[
        {
          id: 'aceitacao',
          title: 'Aceitação',
          body: (
            <>
              <p>Ao usar o {site} você concorda com estes termos e com a <Link to="/privacidade">Política de privacidade</Link>. Ao criar conta, você confirma que leu e aceitou os dois documentos.</p>
              <p>Se não concordar, você ainda pode ler o conteúdo público, mas não deve criar conta, comentar ou se inscrever em eventos.</p>
            </>
          ),
        },
        {
          id: 'servico',
          title: 'O que é o ' + site,
          body: <p>Um observatório digital de divulgação científica do {INSTITUTION.sector} da {INSTITUTION.name} ({INSTITUTION.shortName}). Publicamos artigos, notícias, eventos, imagens e materiais para download sobre física, astrofísica e cosmologia. O uso é gratuito.</p>,
        },
        {
          id: 'conta',
          title: 'Sua conta',
          body: (
            <ul>
              <li>Informe dados verdadeiros, principalmente o nome, que é impresso nos certificados.</li>
              <li>Mantenha sua senha em segredo. Você responde pelo que for feito com a sua conta; se suspeitar de uso indevido, troque a senha e nos avise.</li>
              <li>Algumas funções exigem confirmar o e-mail.</li>
              <li>Podemos suspender ou encerrar contas que violem estes termos. Você pode pedir o encerramento da sua conta a qualquer momento.</li>
            </ul>
          ),
        },
        {
          id: 'conduta',
          title: 'Conduta e comentários',
          body: (
            <>
              <p>Os comentários existem para conversar sobre ciência. Não são permitidos:</p>
              <ul>
                <li>ofensas, ameaças, assédio ou discriminação de qualquer tipo;</li>
                <li>spam, propaganda, correntes ou links enganosos;</li>
                <li>dados pessoais de outras pessoas (telefone, endereço, documentos);</li>
                <li>conteúdo ilegal, que viole direitos autorais ou que se passe por outra pessoa;</li>
                <li>desinformação apresentada como fato científico.</li>
              </ul>
              <p>A equipe pode ocultar ou excluir comentários que descumpram estas regras e, em casos graves ou repetidos, suspender a conta. Os comentários podem ser desativados no site inteiro ou em um conteúdo específico.</p>
            </>
          ),
        },
        {
          id: 'conteudo',
          title: 'Conteúdo do site',
          body: (
            <ul>
              <li><strong>Textos:</strong> podem ser compartilhados citando o {site} e com link para a página original. Para republicar o texto completo ou usá-lo com fins comerciais, peça autorização.</li>
              <li><strong>Imagens:</strong> grande parte vem da NASA Image and Video Library, em domínio público, sempre com o crédito da missão ou instituição. Outras imagens seguem as condições indicadas em cada uma.</li>
              <li><strong>Downloads:</strong> materiais disponibilizados para estudo; respeite as condições indicadas em cada arquivo.</li>
              <li>Os nomes e marcas da {INSTITUTION.name} e de apoiadores pertencem aos seus titulares.</li>
            </ul>
          ),
        },
        {
          id: 'seu-conteudo',
          title: 'O que você publica',
          body: <p>Você continua autor dos seus comentários e nos autoriza a exibi-los no site enquanto estiverem publicados. Membros da equipe que enviam textos, imagens, vídeos e arquivos declaram ter o direito de publicá-los.</p>,
        },
        {
          id: 'eventos',
          title: 'Eventos e inscrições',
          body: (
            <ul>
              <li>A inscrição é pessoal. Em eventos com vagas limitadas, cancele a inscrição se não puder comparecer, liberando a vaga.</li>
              <li>A organização pode mudar data, local, programação ou palestrantes, ou cancelar o evento; avisaremos os inscritos pelo e-mail cadastrado.</li>
              <li>As inscrições podem ser encerradas, lotadas ou temporariamente desativadas.</li>
              <li>Eventos presenciais podem ser fotografados ou filmados para divulgação; avisaremos na programação quando houver gravação.</li>
            </ul>
          ),
        },
        {
          id: 'certificados',
          title: 'Certificados',
          body: (
            <ul>
              <li>São emitidos para quem participou do evento, conforme as regras de cada um (por exemplo, presença confirmada ou código informado no evento).</li>
              <li>Cada certificado tem um código de verificação. Quem tiver o código pode confirmar a autenticidade e ver nome, evento, data e carga horária.</li>
              <li>Certificados obtidos com informações falsas ou de forma fraudulenta serão revogados.</li>
            </ul>
          ),
        },
        {
          id: 'newsletter',
          title: 'Newsletter',
          body: <p>A newsletter é opcional e enviada só para quem se inscreveu. Cada edição tem um link para cancelar a inscrição em um clique.</p>,
        },
        {
          id: 'disponibilidade',
          title: 'Disponibilidade e responsabilidade',
          body: (
            <ul>
              <li>Trabalhamos para manter o site no ar, mas ele pode ficar indisponível para manutenção ou por falhas técnicas, sem garantia de funcionamento ininterrupto.</li>
              <li>O conteúdo tem fins educativos e de divulgação e é revisado com cuidado; se encontrar um erro, avise-nos e corrigiremos publicamente.</li>
              <li>Não respondemos pelo conteúdo de sites externos indicados por links (fontes, transmissões, redes sociais).</li>
            </ul>
          ),
        },
        {
          id: 'alteracoes',
          title: 'Alterações destes termos',
          body: <p>Podemos atualizar estes termos. A data no topo indica a versão em vigor. Mudanças importantes serão avisadas no site; continuar usando a conta depois do aviso significa concordar com a nova versão.</p>,
        },
        {
          id: 'lei',
          title: 'Lei aplicável e contato',
          body: <p>Estes termos seguem a legislação brasileira, incluindo o Marco Civil da Internet (Lei nº 12.965/2014) e a LGPD. Antes de qualquer outra medida, procure-nos pelo e-mail {mail} para resolvermos a questão de forma amigável.</p>,
        },
      ]}
    />
  );
}
