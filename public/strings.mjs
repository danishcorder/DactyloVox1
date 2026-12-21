// Every user-facing string of the two-person rooms UI lives in this one file, so translating DactyloVox
// means editing only this file. Short, simple sentences and no idioms: many Deaf signers use a sign
// language as their first language and read written English/Urdu as a second language.
//   STR.<lang>[key]    normal wording
//   PLAIN.<lang>[key]  even simpler wording, used when "Simple words" is switched on (falls back to STR)
// Placeholders look like {code}. Add a new language by adding a block to STR (and a LANG_DIR entry).
export const LANGS = ['en', 'ur'];
export const LANG_DIR = { en: 'ltr', ur: 'rtl' };

export const STR = {
  en: {
    land_title: 'How do you talk?', tagline: 'Hands in. Voice out. Talk on two phones.', talk_two: 'Talk with someone on 2 phones',
    role_signer_big: 'I use signs', role_signer_sub: 'Deaf or hard of hearing',
    role_hearing_big: 'I hear and speak', role_hearing_sub: 'Speak or type to them',
    have_code: 'Have a code?', join: 'Join', use_alone: 'Use alone on this device',
    resume_btn: 'Go back to your conversation ({code})',
    privacy: 'Messages are text only. Our hosting, database and AI providers process them. They become unreadable after 12 hours.', privacy_link: 'Privacy details',
    safety: 'Not a medical device. Not an interpreter. In an emergency, call your local emergency number.',
    sos_nopeer: 'The other person is not online. Call your local emergency number.',
    welcome_joining: 'You are joining a conversation', welcome_start: 'Start',
    welcome_role_signer: 'You use signs', welcome_role_hearing: 'You hear and speak',
    welcome_text_signer: 'Show signs to the camera. Read their words on your screen.',
    welcome_text_hearing: 'Speak or type. You will see and hear their signs. No camera needed.',
    help: 'Help', menu: 'Menu', ok: 'OK', close: 'Close', back: 'Back', skip: 'Skip', got_it: 'Got it',
    conversation: 'Conversation', camera: 'Camera', replies: 'Quick replies', quick: 'Quick answers',
    new_msg: 'New message', done: 'Done', signs: 'Signs', send: 'Send', edit: 'Edit', cancel: 'Cancel',
    // status
    conn_ok: 'Connected', conn_retry: 'Reconnecting…',
    peer_offline: 'Not here yet', peer_online: 'Online', peer_signing: 'Signing…', peer_talking: 'Talking…',
    peer_reading: 'Reading…', peer_away: 'Away',
    who_signer: 'Signs', who_hearing: 'Speaks', you: '(you)',
    rc_sending: 'Sending…', rc_sent: 'Sent', rc_delivered: 'Delivered', rc_seen: 'Seen', rc_failed: 'Not sent. Tap to try again.',
    log_empty_signer: 'Their words will appear here.', log_empty_hearing: 'Their signs will appear here.',
    // camera
    hint_nohand: 'Show your hand', hint_ok: 'Good. Hold the sign.', hint_closer: 'Move your hand closer',
    hint_farther: 'Move your hand back', hint_center: 'Move your hand to the middle',
    hint_dark: 'Too dark. Turn on a light.', hint_bright: 'Too bright. Move away from the light.',
    camera_off: 'Start the camera to sign.', teach_sign: 'Teach a new sign', teach_go: 'Record', teach_need_word: 'Type the word first.',
    // draft / preview
    draft_empty: 'Your signs will appear here.', wrong_fix: 'Wrong?', wrong_fix_aria: 'Wrong? Tap to fix {word}',
    preview_title: 'Check your sentence', pv_loading: 'Making your sentence…', fix_title: 'Wrong? Choose the right sign',
    remove_word: 'Remove word', signs_title: 'Signs. Tap to add.', added: '{word} added',
    // quick answers: label (short) and text (what is sent)
    q_yes: 'Yes', q_no: 'No', q_wait: 'Wait', q_repeat: 'Repeat', q_slower: 'Slower', q_write: 'Write it', q_deaf: 'I am Deaf',
    q_yes_t: 'Yes.', q_no_t: 'No.', q_wait_t: 'Please wait.', q_repeat_t: 'Please say it again.',
    q_slower_t: 'Please speak slower.', q_write_t: 'Please write it.', q_deaf_t: 'I am Deaf. Please write or type.',
    // alerts
    al_msg: 'New message', al_lost: 'No connection. Trying again.', al_back: 'Connected again', al_peer: 'The other person is here',
    al_help: 'Help is coming',
    sos_text: 'I cannot speak. I need help.', sos_sent_title: 'Alert sent to the other phone', sos_sent_sub: 'It only rings if that phone is open. Call your emergency number.',
    sos_ack_title: 'Help is coming', sos_ack_sub: 'The other person is helping you.',
    sos_title: 'EMERGENCY', sos_incoming: 'This person needs help. They cannot speak.', im_helping: 'I am helping', helping_text: 'I am helping you.',
    // hearing
    coach_title: 'How to talk with a Deaf person',
    coach_1: 'Face the phone.', coach_2: 'Speak clearly, one sentence at a time.', coach_3: 'Wait for their reply.',
    coach_4: 'Short sentences work best.', coach_5: 'Typing is fine too.',
    they_signing: 'They are signing…', i_heard: 'I heard:', type_here: 'Type a message',
    mic_start: 'Tap to speak', mic_stop: 'Tap to stop', mic_listening: 'Listening…', mic_transcribing: 'Writing it down…',
    // share / menu
    share_title: 'Invite the other person', code_label: 'Code:', link_label: 'Invite link', copy_link: 'Copy link', share: 'Share',
    waiting_peer: 'Waiting for the other person to scan or open the link.', continue: 'Continue',
    language: 'Language', plain_mode: 'Simple words', caption_size: 'Caption size', speak_incoming: 'Speak incoming messages',
    text_size: 'Text size', invite: 'Invite', show_tour: 'Show tour', feedback: 'Send feedback',
    delete_now: 'Delete this conversation now', leave: 'Leave', confirm_delete: 'Delete this conversation now for both people?',
    confirm_leave: 'Leave this conversation?', delete_yes: 'Delete', leave_yes: 'Leave',
    // tour
    tour_step: 'Step {n} of 3', tour_next: 'Next', tour_done: 'Start',
    tour_signer_1: 'Show a sign to the camera.', tour_signer_2: 'Check the sentence. Then send.', tour_signer_3: 'Read their words here.',
    tour_hearing_1: 'Speak or type.', tour_hearing_2: 'Check. Then send.', tour_hearing_3: 'See and hear their signs.',
    // toasts / errors
    t_copied: 'Link copied', t_sent: 'Sent', t_deleted: 'Conversation deleted', t_ended: 'This conversation has ended.',
    t_mic_denied: 'Microphone is blocked. You can type instead.', t_mic_none: 'No microphone found. You can type instead.',
    e_room_not_found: 'We cannot find this room. Check the code.', e_room_full: 'This room already has two people.',
    e_room_expired: 'This room has expired.', e_generic: 'Something went wrong. Try again.', e_rooms_off: 'Rooms are not available right now.',
    e_code: 'Type the 6-character code.',
  },
  ur: {
    land_title: 'آپ کیسے بات کرتے ہیں؟', tagline: 'اشارے اندر، آواز باہر۔ دو فونز پر بات کریں۔', talk_two: 'دو فونز پر بات کریں',
    role_signer_big: 'میں اشاروں سے بات کرتا ہوں', role_signer_sub: 'بہرا یا کم سننے والا',
    role_hearing_big: 'میں سنتا اور بولتا ہوں', role_hearing_sub: 'بول کر یا لکھ کر بات کریں',
    have_code: 'کوڈ ہے؟', join: 'شامل ہوں', use_alone: 'اس فون پر اکیلے استعمال کریں',
    resume_btn: 'اپنی بات چیت پر واپس جائیں ({code})',
    privacy: 'پیغامات صرف تحریر ہیں۔ ہمارے ہوسٹنگ، ڈیٹابیس اور اے آئی فراہم کنندگان انہیں پروسیس کرتے ہیں۔ 12 گھنٹے بعد یہ پڑھے نہیں جا سکتے۔', privacy_link: 'پرائیویسی کی تفصیل',
    safety: 'یہ طبی آلہ نہیں ہے اور مترجم کا متبادل بھی نہیں۔ ہنگامی صورت میں اپنے مقامی ایمرجنسی نمبر پر کال کریں۔',
    sos_nopeer: 'دوسرا شخص آن لائن نہیں ہے۔ اپنے مقامی ایمرجنسی نمبر پر کال کریں۔',
    welcome_joining: 'آپ بات چیت میں شامل ہو رہے ہیں', welcome_start: 'شروع کریں',
    welcome_role_signer: 'آپ اشاروں سے بات کرتے ہیں', welcome_role_hearing: 'آپ سنتے اور بولتے ہیں',
    welcome_text_signer: 'کیمرے کو اشارے دکھائیں۔ ان کے الفاظ اسکرین پر پڑھیں۔',
    welcome_text_hearing: 'بولیں یا لکھیں۔ آپ ان کے اشارے دیکھیں اور سنیں گے۔ کیمرا نہیں چاہیے۔',
    help: 'مدد', menu: 'مینو', ok: 'ٹھیک ہے', close: 'بند کریں', back: 'پیچھے', skip: 'چھوڑیں', got_it: 'سمجھ گیا',
    conversation: 'بات چیت', camera: 'کیمرا', replies: 'فوری جواب', quick: 'فوری جواب',
    new_msg: 'نیا پیغام', done: 'مکمل', signs: 'اشارے', send: 'بھیجیں', edit: 'بدلیں', cancel: 'منسوخ',
    conn_ok: 'جڑا ہوا ہے', conn_retry: 'دوبارہ جڑ رہا ہے…',
    peer_offline: 'ابھی نہیں آئے', peer_online: 'موجود ہیں', peer_signing: 'اشارے کر رہے ہیں…', peer_talking: 'بول رہے ہیں…',
    peer_reading: 'پڑھ رہے ہیں…', peer_away: 'دور ہیں',
    who_signer: 'اشارے', who_hearing: 'آواز', you: '(آپ)',
    rc_sending: 'بھیج رہے ہیں…', rc_sent: 'بھیج دیا', rc_delivered: 'پہنچ گیا', rc_seen: 'دیکھ لیا', rc_failed: 'نہیں گیا۔ دوبارہ دبائیں۔',
    log_empty_signer: 'ان کے الفاظ یہاں نظر آئیں گے۔', log_empty_hearing: 'ان کے اشارے یہاں نظر آئیں گے۔',
    hint_nohand: 'اپنا ہاتھ دکھائیں', hint_ok: 'ٹھیک ہے۔ اشارہ روکیں۔', hint_closer: 'ہاتھ قریب لائیں',
    hint_farther: 'ہاتھ پیچھے کریں', hint_center: 'ہاتھ بیچ میں لائیں',
    hint_dark: 'اندھیرا ہے۔ روشنی کریں۔', hint_bright: 'بہت روشنی ہے۔ روشنی سے ہٹیں۔',
    camera_off: 'اشارے کے لیے کیمرا شروع کریں۔', teach_sign: 'نیا اشارہ سکھائیں', teach_go: 'ریکارڈ', teach_need_word: 'پہلے لفظ لکھیں۔',
    draft_empty: 'آپ کے اشارے یہاں نظر آئیں گے۔', wrong_fix: 'غلط؟', wrong_fix_aria: 'غلط؟ {word} ٹھیک کرنے کے لیے دبائیں',
    preview_title: 'اپنا جملہ دیکھیں', pv_loading: 'جملہ بن رہا ہے…', fix_title: 'غلط؟ صحیح اشارہ چنیں',
    remove_word: 'لفظ ہٹائیں', signs_title: 'اشارے۔ شامل کرنے کے لیے دبائیں۔', added: '{word} شامل ہوا',
    q_yes: 'ہاں', q_no: 'نہیں', q_wait: 'رکیں', q_repeat: 'دوبارہ', q_slower: 'آہستہ', q_write: 'لکھیں', q_deaf: 'میں بہرا ہوں',
    q_yes_t: 'جی ہاں۔', q_no_t: 'نہیں۔', q_wait_t: 'براہ کرم رکیں۔', q_repeat_t: 'براہ کرم دوبارہ کہیں۔',
    q_slower_t: 'براہ کرم آہستہ بولیں۔', q_write_t: 'براہ کرم لکھ دیں۔', q_deaf_t: 'میں بہرا ہوں۔ براہ کرم لکھیں۔',
    al_msg: 'نیا پیغام', al_lost: 'رابطہ نہیں ہے۔ دوبارہ کوشش ہو رہی ہے۔', al_back: 'دوبارہ جڑ گیا', al_peer: 'دوسرا شخص آ گیا ہے',
    al_help: 'مدد آ رہی ہے',
    sos_text: 'میں بول نہیں سکتا۔ مجھے مدد چاہیے۔', sos_sent_title: 'دوسرے فون پر الرٹ بھیج دیا', sos_sent_sub: 'یہ صرف تب بجتا ہے جب وہ فون کھلا ہو۔ ایمرجنسی نمبر پر کال کریں۔',
    sos_ack_title: 'مدد آ رہی ہے', sos_ack_sub: 'دوسرا شخص آپ کی مدد کر رہا ہے۔',
    sos_title: 'ایمرجنسی', sos_incoming: 'اس شخص کو مدد چاہیے۔ یہ بول نہیں سکتے۔', im_helping: 'میں مدد کر رہا ہوں', helping_text: 'میں آپ کی مدد کر رہا ہوں۔',
    coach_title: 'بہرے شخص سے بات کیسے کریں',
    coach_1: 'فون کی طرف منہ کریں۔', coach_2: 'صاف بولیں، ایک وقت میں ایک جملہ۔', coach_3: 'ان کے جواب کا انتظار کریں۔',
    coach_4: 'چھوٹے جملے بہتر ہیں۔', coach_5: 'لکھنا بھی ٹھیک ہے۔',
    they_signing: 'وہ اشارے کر رہے ہیں…', i_heard: 'میں نے سنا:', type_here: 'پیغام لکھیں',
    mic_start: 'بولنے کے لیے دبائیں', mic_stop: 'روکنے کے لیے دبائیں', mic_listening: 'سن رہا ہے…', mic_transcribing: 'لکھ رہا ہے…',
    share_title: 'دوسرے شخص کو بلائیں', code_label: 'کوڈ:', link_label: 'دعوتی لنک', copy_link: 'لنک کاپی کریں', share: 'شیئر کریں',
    waiting_peer: 'دوسرے شخص کے اسکین یا لنک کھولنے کا انتظار ہے۔', continue: 'جاری رکھیں',
    language: 'زبان', plain_mode: 'آسان الفاظ', caption_size: 'تحریر کا سائز', speak_incoming: 'آنے والے پیغام بول کر سنائیں',
    text_size: 'تحریر کا سائز', invite: 'دعوت', show_tour: 'سیر دکھائیں', feedback: 'رائے بھیجیں',
    delete_now: 'یہ بات چیت ابھی مٹائیں', leave: 'باہر نکلیں', confirm_delete: 'یہ بات چیت دونوں کے لیے ابھی مٹا دیں؟',
    confirm_leave: 'بات چیت چھوڑیں؟', delete_yes: 'مٹائیں', leave_yes: 'باہر نکلیں',
    tour_step: 'مرحلہ {n} از 3', tour_next: 'آگے', tour_done: 'شروع کریں',
    tour_signer_1: 'کیمرے کو اشارہ دکھائیں۔', tour_signer_2: 'جملہ دیکھیں۔ پھر بھیجیں۔', tour_signer_3: 'ان کے الفاظ یہاں پڑھیں۔',
    tour_hearing_1: 'بولیں یا لکھیں۔', tour_hearing_2: 'دیکھیں۔ پھر بھیجیں۔', tour_hearing_3: 'ان کے اشارے دیکھیں اور سنیں۔',
    t_copied: 'لنک کاپی ہو گیا', t_sent: 'بھیج دیا', t_deleted: 'بات چیت مٹ گئی', t_ended: 'یہ بات چیت ختم ہو گئی ہے۔',
    t_mic_denied: 'مائیکروفون بند ہے۔ آپ لکھ سکتے ہیں۔', t_mic_none: 'مائیکروفون نہیں ملا۔ آپ لکھ سکتے ہیں۔',
    e_room_not_found: 'یہ کمرہ نہیں ملا۔ کوڈ دیکھیں۔', e_room_full: 'اس کمرے میں دو لوگ پہلے سے ہیں۔',
    e_room_expired: 'یہ کمرہ ختم ہو چکا ہے۔', e_generic: 'کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔', e_rooms_off: 'کمرے ابھی دستیاب نہیں ہیں۔',
    e_code: '6 حروف کا کوڈ لکھیں۔',
  },
};

export const PLAIN = {
  en: {
    land_title: 'Who are you?', role_signer_sub: 'I cannot hear', role_hearing_sub: 'I can hear',
    welcome_text_signer: 'Show signs to the camera. Read words on the screen.',
    welcome_text_hearing: 'Speak or type. You see and hear signs.',
    done: 'Finish', signs: 'Sign list', peer_signing: 'Signing', peer_talking: 'Talking', peer_reading: 'Reading',
    peer_offline: 'Not here', conn_retry: 'No internet. Trying again.',
    hint_closer: 'Hand closer', hint_farther: 'Hand back', hint_center: 'Hand in the middle', hint_dark: 'Too dark. Need light.',
    hint_bright: 'Too bright.', hint_ok: 'Good. Hold.', hint_nohand: 'Show hand',
    preview_title: 'Is this OK?', wrong_fix: 'Wrong?', q_repeat: 'Again', q_slower: 'Slow', q_write: 'Write',
    q_repeat_t: 'Say it again, please.', q_slower_t: 'Slow, please.', q_write_t: 'Write it, please.',
    q_deaf_t: 'I am Deaf. Write, please.', sos_ack_title: 'Help is coming', sos_ack_sub: 'Someone is helping you.',
    sos_sent_sub: 'Rings only if that phone is open. Call emergency.', rc_seen: 'Seen', rc_failed: 'Not sent. Tap to try again.',
    tour_signer_2: 'Check. Then send.', tour_signer_3: 'Read here.',
    al_lost: 'No internet. Trying again.', delete_now: 'Delete all now', privacy: 'Text only. Hosting, database and AI providers process it. Unreadable after 12 hours.',
  },
  ur: {
    land_title: 'آپ کون ہیں؟', role_signer_sub: 'میں سن نہیں سکتا', role_hearing_sub: 'میں سن سکتا ہوں',
    done: 'ختم', signs: 'اشاروں کی فہرست', peer_signing: 'اشارے', peer_talking: 'بول رہے ہیں', peer_reading: 'پڑھ رہے ہیں',
    hint_closer: 'ہاتھ قریب', hint_farther: 'ہاتھ پیچھے', hint_center: 'ہاتھ بیچ میں', hint_dark: 'اندھیرا ہے۔ روشنی چاہیے۔',
    hint_bright: 'بہت روشنی ہے۔', hint_ok: 'ٹھیک ہے۔ روکیں۔', hint_nohand: 'ہاتھ دکھائیں',
    preview_title: 'کیا یہ ٹھیک ہے؟', q_repeat: 'پھر', q_slower: 'آہستہ', q_write: 'لکھیں',
    sos_ack_sub: 'کوئی آپ کی مدد کر رہا ہے۔', al_lost: 'انٹرنیٹ نہیں ہے۔ دوبارہ کوشش ہو رہی ہے۔',
  },
};

// ---- Voice-loss mode (merged into STR so one lookup table serves the whole app). Urdu needs native review.
export const VOICE_STR = {
  en: {
    voice_card_big: 'I lost my voice', voice_card_sub: 'Tap to talk. No camera needed.',
    voice_title: 'Talk by tapping', voice_said: 'You said', voice_nothing: 'Tap a button. It will be spoken and shown here.',
    voice_tab_quick: 'Quick', voice_tab_board: 'Phrases', voice_tabs_aria: 'Choose a screen', voice_lang_aria: 'Language',
    voice_type_label: 'Or type what you want to say', voice_speak: 'Speak', voice_typed_note: 'Typed words are spoken. They are never saved.',
    voice_cat_all: 'All', voice_cat_fav: 'Favourites', voice_cat_recent: 'Recent', voice_cats_aria: 'Phrase groups',
    voice_empty_fav: 'No favourites yet. Tap the star next to a phrase.', voice_empty_recent: 'Nothing said yet.',
    voice_star: 'Add to favourites: {text}', voice_unstar: 'Remove from favourites: {text}',
    voice_edit: 'Edit phrases', voice_edit_done: 'Done editing', voice_add_label: 'New phrase', voice_add: 'Add', voice_save: 'Save',
    voice_cancel: 'Cancel', voice_cat_label: 'Group', voice_change: 'Change', voice_hide: 'Hide', voice_delete: 'Delete',
    voice_delete_sure: 'Tap again to delete', voice_restore: 'Show all built-in phrases',
    voice_saved_local: 'Your phrases stay on this phone only.',
    voice_save_failed: 'Could not save on this phone. Your phrases may be lost when you close this page.',
    voice_limit: 'You have 40 phrases. Delete one to add another.', voice_empty_text: 'Write a phrase first.',
    voice_sos_limit: 'This screen speaks and shows words. It does not call anyone or send an alert. If you are in danger, call your local emergency number.',
    voice_tab_pain: 'Pain', pain_level: 'How bad is the pain? 0 is no pain. 10 is the worst.', pain_where: 'Where does it hurt? (you can skip this)',
    pain_say: 'Say it', pain_preview: 'This will be said:', pain_pick: 'Choose a number first.', pain_face: 'Pain {n} out of 10', pain_part_pressed: 'Selected',
    pain_note: 'A simple guide, not a medical test. Staff will still check you.',
    cat_now: 'Now', cat_needs: 'Needs', cat_body: 'My body', cat_people: 'People',
  },
  ur: {
    voice_card_big: 'میری آواز چلی گئی', voice_card_sub: 'بٹن دبائیں۔ کیمرے کی ضرورت نہیں۔',
    voice_title: 'بٹن دبا کر بات کریں', voice_said: 'آپ نے کہا', voice_nothing: 'کوئی بٹن دبائیں۔ بات سنائی جائے گی اور یہاں دکھائی جائے گی۔',
    voice_tab_quick: 'فوری', voice_tab_board: 'جملے', voice_tabs_aria: 'اسکرین چنیں', voice_lang_aria: 'زبان',
    voice_type_label: 'یا جو کہنا ہے وہ لکھیں', voice_speak: 'بولیں', voice_typed_note: 'لکھے ہوئے الفاظ بولے جاتے ہیں۔ وہ کہیں محفوظ نہیں ہوتے۔',
    voice_cat_all: 'سب', voice_cat_fav: 'پسندیدہ', voice_cat_recent: 'حالیہ', voice_cats_aria: 'جملوں کے گروپ',
    voice_empty_fav: 'ابھی کوئی پسندیدہ جملہ نہیں۔ جملے کے ساتھ ستارے کو دبائیں۔', voice_empty_recent: 'ابھی کچھ نہیں کہا گیا۔',
    voice_star: 'پسندیدہ میں شامل کریں: {text}', voice_unstar: 'پسندیدہ سے ہٹائیں: {text}',
    voice_edit: 'جملے بدلیں', voice_edit_done: 'تبدیلی ختم', voice_add_label: 'نیا جملہ', voice_add: 'شامل کریں', voice_save: 'محفوظ کریں',
    voice_cancel: 'منسوخ', voice_cat_label: 'گروپ', voice_change: 'بدلیں', voice_hide: 'چھپائیں', voice_delete: 'حذف کریں',
    voice_delete_sure: 'حذف کرنے کے لیے دوبارہ دبائیں', voice_restore: 'تمام بنے ہوئے جملے دکھائیں',
    voice_saved_local: 'آپ کے جملے صرف اسی فون میں رہتے ہیں۔',
    voice_save_failed: 'اس فون پر محفوظ نہیں ہو سکا۔ صفحہ بند کرنے پر جملے ختم ہو سکتے ہیں۔',
    voice_limit: 'آپ کے 40 جملے ہو چکے ہیں۔ نیا شامل کرنے کے لیے ایک حذف کریں۔', voice_empty_text: 'پہلے جملہ لکھیں۔',
    voice_sos_limit: 'یہ اسکرین بولتی اور الفاظ دکھاتی ہے۔ یہ کسی کو فون نہیں کرتی اور کوئی الرٹ نہیں بھیجتی۔ خطرے میں ہوں تو اپنے مقامی ہنگامی نمبر پر کال کریں۔',
    voice_tab_pain: 'درد', pain_level: 'درد کتنا ہے؟ 0 کا مطلب درد نہیں۔ 10 سب سے زیادہ۔', pain_where: 'درد کہاں ہے؟ (چاہیں تو چھوڑ دیں)',
    pain_say: 'بولیں', pain_preview: 'یہ کہا جائے گا:', pain_pick: 'پہلے ایک نمبر چنیں۔', pain_face: '10 میں سے {n} درد', pain_part_pressed: 'چنا ہوا',
    pain_note: 'یہ ایک سادہ رہنما ہے، طبی ٹیسٹ نہیں۔ عملہ پھر بھی آپ کو دیکھے گا۔',
    cat_now: 'ابھی', cat_needs: 'ضرورت', cat_body: 'میرا جسم', cat_people: 'لوگ',
  },
};
Object.assign(STR.en, VOICE_STR.en); Object.assign(STR.ur, VOICE_STR.ur);

/** t = makeT(() => lang, () => plainOn);  t('conn_ok');  t('resume_btn', {code: 'ABC234'}) */
export function makeT(getLang, getPlain = () => false) {
  return (key, vars) => {
    const l = LANGS.includes(getLang()) ? getLang() : 'en';
    let s = (getPlain() && PLAIN[l]?.[key]) || STR[l]?.[key] || STR.en[key] || key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}
