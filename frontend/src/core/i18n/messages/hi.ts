// Hindi translations. Missing keys fall back to en.ts at runtime.
import type en from './en'

const hi: Partial<typeof en> = {
  // ── Language switcher ────────────────────────────────────────────────────
  locale_english:            'English',
  locale_hindi:              'हिन्दी',

  // ── Header / shell ───────────────────────────────────────────────────────
  header_logout:             'लॉगआउट',
  header_notifications:      'सूचनाएँ',
  header_two_factor:         'द्वि-कारक प्रमाणीकरण',
  header_language:           'भाषा',
  header_search:             'खोज',
  header_notifications_none: 'कोई सूचना नहीं',
  header_mark_all_read:      'सभी को पढ़ा हुआ चिह्नित करें',
  header_view_all:           'सभी देखें',

  // ── Sidebar ──────────────────────────────────────────────────────────────
  sidebar_applications:      'आवेदन',
  sidebar_my_inbox:          'मेरा इनबॉक्स',
  sidebar_my_applications:   'मेरे आवेदन',
  sidebar_new_application:   'नया आवेदन',
  sidebar_modules:           'मॉड्यूल',
  sidebar_pages:             'पृष्ठ',
  sidebar_reports:           'रिपोर्ट',
  sidebar_management:        'प्रबंधन',
  sidebar_admin:             'प्रशासन',
  sidebar_platform:          'GFP प्लेटफ़ॉर्म',

  // ── Login ────────────────────────────────────────────────────────────────
  login_welcome:             'पुनः स्वागत है',
  login_tagline:             'अपने डैशबोर्ड तक पहुँचने और वित्तीय वर्कफ़्लो प्रबंधित करने के लिए साइन इन करें।',
  login_platform_label:      'सरकारी वित्तीय प्लेटफ़ॉर्म',
  login_id_label:            'लॉगिन आईडी',
  login_password_label:      'पासवर्ड',
  login_id_placeholder:      'अपनी लॉगिन आईडी दर्ज करें',
  login_password_placeholder:'अपना पासवर्ड दर्ज करें',
  login_sign_in:             'साइन इन करें',
  login_signing_in:          'साइन इन हो रहा है...',
  login_sso:                 'SSO से साइन इन करें',
  login_quick_dev:           'त्वरित लॉगिन — केवल विकास हेतु',
  login_failed:              'लॉगिन विफल। क्रेडेंशियल जाँचें।',
  login_footer:              'GFP प्लेटफ़ॉर्म v1.0 · गोपनीय',
  login_or:                  'या',

  // ── MFA ──────────────────────────────────────────────────────────────────
  mfa_verify_title:          'द्वि-कारक प्रमाणीकरण',
  mfa_enroll_title:          'द्वि-कारक प्रमाणीकरण सेट करें',
  mfa_verify_hint:           'अपने प्रमाणक ऐप से 6-अंकीय कोड दर्ज करें',
  mfa_enroll_hint:           'QR कोड स्कैन करें, फिर 6-अंकीय कोड दर्ज करें',
  mfa_code_label:            'प्रमाणीकरण कोड',
  mfa_verify_button:         'सत्यापित करें',
  mfa_enroll_button:         'सक्षम करें और आगे बढ़ें',
  mfa_verifying:             'सत्यापित हो रहा है...',
  mfa_back_to_login:         '← लॉगिन पर वापस',
  mfa_incorrect:             'गलत प्रमाणीकरण कोड।',

  // ── Inbox ────────────────────────────────────────────────────────────────
  inbox_title:               'मेरा इनबॉक्स',
  inbox_subtitle:            'आपको सौंपे गए आवेदन',
  inbox_empty:               'इनबॉक्स खाली है',
  inbox_empty_hint:          'चयनित तिथि सीमा में कोई आवेदन नहीं — ऊपर से सीमा बढ़ाएँ',
  inbox_search_placeholder:  'आवेदन क्रमांक, स्थिति, चरण खोजें…',
  inbox_urgent:              '{count} अत्यावश्यक',
  inbox_of_total:            'कुल {total} में से {shown}',

  // ── My Applications ──────────────────────────────────────────────────────
  apps_title:                'मेरे आवेदन',
  apps_subtitle:             'आपके द्वारा बनाए गए या जिनसे आप जुड़े हैं, सभी आवेदन',
  apps_new:                  'नया आवेदन',
  apps_empty:                'कोई आवेदन नहीं मिला',

  // ── New Application ──────────────────────────────────────────────────────
  newapp_title:              'नया आवेदन',
  newapp_subtitle:           'नया आवेदन शुरू करने के लिए वर्कफ़्लो चुनें',
  newapp_no_workflows:       'कोई वर्कफ़्लो उपलब्ध नहीं',
  newapp_get_started:        'शुरू करें',
  newapp_remarks:            'वैकल्पिक टिप्पणी',

  // ── Application Detail / Workspace ───────────────────────────────────────
  appdet_not_found:          'आवेदन नहीं मिला या पहुँच अस्वीकृत',
  appdet_go_back:            'वापस जाएँ',
  appdet_history:            'इतिहास',
  appdet_documents:          'दस्तावेज़',
  appdet_submit_for_review:  'समीक्षा हेतु सबमिट करें',
  appdet_workflow_history:   'वर्कफ़्लो इतिहास',
  appdet_upload_documents:   'दस्तावेज़ अपलोड करें',
  appdet_stage_timeline:     'चरण समयरेखा',
  appdet_forms:              'फ़ॉर्म',
  appdet_no_stages:          'अभी कोई चरण नहीं',
  appdet_select_form:        'बाएँ पैनल से फ़ॉर्म चुनें',
  appdet_form_fill:          'भरें',
  appdet_form_current:       'वर्तमान',
  appdet_form_done:          'पूर्ण',
  appdet_form_required:      'आवश्यक',
  appdet_form_optional:      'वैकल्पिक',
  appdet_form_in_progress:   'प्रगति पर',
  appdet_form_new:           'नया',
  appdet_form_no_doc:        'कोई दस्तावेज़ अपलोड नहीं',

  // ── Dashboard ────────────────────────────────────────────────────────────
  dash_pending_approvals:    'फ़ॉर्म-वार लंबित अनुमोदन',
  dash_pending_none:         'अभी कोई अनुमोदन लंबित नहीं',
  dash_budget_by_head:       'शीर्ष-वार बजट आवंटन',
  dash_budget_none:          'अभी तक कोई बजट आवंटन नहीं',
  dash_forms_overview:       'सभी फ़ॉर्म का सारांश',
  dash_recent_records:       'हाल में अद्यतन रिकॉर्ड',
  dash_recent_none:          'अभी तक कोई रिकॉर्ड नहीं',

  // ── Common ───────────────────────────────────────────────────────────────
  common_refresh:            'ताज़ा करें',
  common_save:               'सहेजें',
  common_cancel:             'रद्द करें',
  common_close:              'बंद करें',
  common_clear:              'साफ़ करें',
  common_search:             'खोजें',
  common_loading:            'लोड हो रहा है…',
  common_open:               'खोलें',
  common_delete:             'हटाएँ',
  common_confirm:            'पुष्टि करें',
  common_yes:                'हाँ',
  common_no:                 'नहीं',
}

export default hi
