import logoSynapse from "../../assets/logo-synapse.png";
import "./SiteFooter.css";

/**
 * Pied de page du site public. Les pages Aide, Mentions légales et Contact
 * n'existent pas encore : leurs intitulés sont affichés sans lien.
 */
export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <img className="site-footer__logo" src={logoSynapse} alt="Synapse" />
        <p className="site-footer__text">
          Synapse · Plateforme de vie étudiante · Faculté Polydisciplinaire de Khouribga
          · Université Sultan Moulay Slimane
        </p>
        <ul className="site-footer__links">
          <li>Aide</li>
          <li>Mentions légales</li>
          <li>Contact</li>
        </ul>
      </div>
    </footer>
  );
}
