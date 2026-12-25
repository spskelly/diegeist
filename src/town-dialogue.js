import { BUILDING_DEFS, VILLAGER_DEFS } from './town-data.js';
import { getTown, getVillagerStatus } from './town-state.js';

const DIALOGUE_MOODS = ['camping', 'settled', 'content', 'delighted'];
const DIALOGUE_BOSS_NAMES = /brood mother|rat king|bone lord|void tyrant/i;

// story entries are [text, gate]. 'after' is the 1-based number of an earlier story line.
// ids come from position, so only append: saves remember them.
const VILLAGER_SCRIPTS = {
  lena: {
    first: 'Lena. I grow things. I did, anyway. Is the river still where we left it?',
    arrival: [
      ['Narrator', 'Lena comes up the last step and stands very still, looking at the grass.'],
      ['Lena', 'Somebody has let this field go. ...It was me. I was not here.'],
      ['Lena', 'Right. Find me a patch with sun on it, and nobody has to cry.'],
    ],
    gift: [
      ['Lena', 'Sit. No, sit. You go down there on an empty stomach, I have seen you.'],
      ['Narrator', 'The table is long. Lena has set places for people who are not back yet.'],
      ['Lena', 'Take two bottles of the green. It is mostly barley. Mostly.'],
    ],
    story: [
      ['I kept counting rows down there. No rows. I counted them anyway.'],
      ['First furrow in. The soil took it like it had been waiting with its mouth open. In a nice way.', { housed: true }],
      ['Duff is back, so the barley is spoken for. I had plans for that barley. Bread plans.', { rescued: 'duff' }],
      ['Mira says feverleaf just turns up between my rows. It does. I plant it where she will find it.', { rescued: 'mira' }],
      ['Duff traded me a story for a sack of grain. Bad trade. I have another sack ready.', { rescued: 'duff', returns: 3, after: 3 }],
      ['Mira asked what I cooked when the town went. Soup. I never found out who ate it.', { mood: 'content', after: 4 }],
      ['You have been deep. Down there, did anything smell like supper? Never mind. Do not answer.', { deepest: 6 }],
      ['Duff, Mira and me eat on the step now. Nobody planned it. Do not mention it or it stops.', { mood: 'delighted', rescued: 'duff', after: 5 }],
    ],
    react: {
      die_monster: 'Something got its teeth in you. Eat this. Arguing comes after.',
      die_trap: 'A hole in the floor? I lost a goat that way. You are bigger than the goat. Look down.',
      die_boss: 'The big one, was it? Sit a minute. It will still be big tomorrow.',
      deepest: 'Further down than ever. You have the look of soil that has been turned over.',
      boss: 'You brought one of the big ones down. I am making the pie. There is only the one pie.',
      victory: 'It is quiet under the field. I put my ear to it. Just worms. Lovely, ordinary worms.',
      recall: 'Back early and in one piece. That is not giving up, that is knowing when to come in.',
      portal: 'That door in the air is bothering the hens. We do not have hens yet. It will.',
      neighbor: ['forge', 'Kael has lit the forge. If one spark gets in my straw, I know where Kael sleeps.'],
      wish: 'You did the thing I asked. I had already decided you would not. Glad to be wrong.',
    },
    camping: [
      'I can sleep on dirt. I object to sleeping on dirt that could be growing something.',
      'A farmer with no farm is just a person with opinions about weather.',
      'I have been looking at that patch over there. It has been looking back.',
    ],
    settled: [
      'Rain by evening. Or not. My knee has been out of practice.',
      'Weeds came back with everything else. Somebody remembered them. Who would do that?',
      'Eat before you go. That is the whole of my wisdom today.',
    ],
    content: [
      'Good ground, this. It holds water and it does not talk.',
      'I sang while hoeing and only noticed after. It has been a while.',
      'If you see a scarecrow down there, leave it. It did not work when it was up here.',
    ],
    delighted: [
      'The barley is up to my elbow. I keep touching it to check.',
      'I slept through the night. All of it. Told nobody but you.',
      'There is a place at the table. There is always going to be, so stop looking surprised.',
    ],
  },
  kael: {
    first: 'Kael. Smith. If anything you are holding is mine, I want to see what you did to it.',
    arrival: [
      ['Narrator', 'Kael climbs out with both fists closed, as if still holding the tongs.'],
      ['Kael', 'How long? ...No. Do not tell me. Tell me if there is coal.'],
    ],
    gift: [
      ['Kael', 'Hand it here. The hilt. You have been gripping it wrong since you found me.'],
      ['Narrator', 'Kael works without speaking until the metal stops complaining.'],
      ['Kael', 'From now you pay for the iron and most of my time. The rest of my time is yours.'],
    ],
    story: [
      ['I remember every blade I made. I do not remember my own front door. Odd order to lose things.'],
      ['Fire is lit. It burns the right color. I checked twice, and then I stood there a while.', { housed: true }],
      ['Bronk is up? I made Bronk a sword once. Ask what happened to it. Do not say I asked.', { rescued: 'bronk' }],
      ['Bronk says the sword went to a recruit who held the north gate. There is no north gate.', { rescued: 'bronk', returns: 3, after: 3 }],
      ['I am making another. Same weight. Bronk has not ordered it and has not told me to stop.', { mood: 'content', after: 4 }],
      ['That iron you carry up from deep down is warm before I heat it. I am choosing not to mind.', { deepest: 6 }],
      ['Gave Bronk the sword. We stood there. Bronk said "Good weight." I had to go and tend the fire.', { mood: 'delighted', after: 5 }],
    ],
    react: {
      die_monster: 'Teeth marks on the pauldron. You let it get that close? I can fix the metal.',
      die_trap: 'Spring steel did that. Decent spring steel. I hate it.',
      die_boss: 'Big thing, hit you once, over. Temper something and go and have that talk again.',
      deepest: 'New depth. New scratches. Some of these I cannot name the tool for.',
      boss: 'You felled a big one and the edge held. That second part is mine.',
      victory: 'You finished it with something I had my hands on. I am going to sit down.',
      recall: 'Walked home with your gear whole. Best thing a customer ever did for me.',
      portal: 'Your hole in the air hums in B flat. I keep hammering along to it.',
      neighbor: ['mine', 'Grist is digging. Iron at my door instead of on my back. I could kiss the old mole.'],
      wish: 'You saw to it. I said I did not mind either way. I minded.',
    },
    camping: [
      'A smith without a forge is a loud person with a hammer.',
      'I tried to shoe a rock. For practice. The rock is fine.',
      'Stone, timber, and somewhere my sparks will not start an argument.',
    ],
    settled: [
      'Bring me work. A bent spoon. I am not proud.',
      'Oil your blade. I can hear it from here.',
      'The anvil rings the same as before. That helps more than I would have guessed.',
    ],
    content: [
      'Good draw on the chimney today. Do not talk to me, I am enjoying it.',
      'My hands are coming back. The left one first, strangely.',
      'You stopped dragging your sword tip. Somebody noticed.',
    ],
    delighted: [
      'I whistled. If Duff tells you I sang, Duff is lying.',
      'There is nothing on the bench that needs me. I am making a hinge for the joy of it.',
      'Put your name on your gear. No? Then I will. I want it coming back.',
    ],
  },
  wren: {
    first: 'Wren. I scout. I had the whole town in my head, and now there are holes in it.',
    arrival: [
      ['Narrator', 'Wren is out of the dark first and does a full lap before saying anything.'],
      ['Wren', 'Three exits, one river, no roof. I have had worse.'],
      ['Wren', 'Do not walk behind me yet. I am not used to footsteps that stop when mine do.'],
    ],
    gift: [
      ['Wren', 'Close your eyes. Now tell me how many birds. ...Zero. Listen again.'],
      ['Narrator', 'An hour goes by. It is the longest Wren has stayed in one place.'],
      ['Wren', 'There. Now you hear the corners. Do not thank me, it does not switch off.'],
    ],
    story: [
      ['It was not dark where I was. It was a map with nothing drawn on it, in every direction.'],
      ['From the top you can see where the streets were. The grass grows shorter there.', { housed: true }],
      ['Duff sings the same verse twice. Every time. I want it known that I noticed first.', { rescued: 'duff' }],
      ['Sable asks me what I hear at night. Then tells me what I am about to hear. Rude. Accurate.', { rescued: 'sable' }],
      ['Duff stopped singing last night. I came down to check. That was the plan all along, apparently.', { rescued: 'duff', returns: 3, after: 3 }],
      ['Past floor five the sounds come back before you make them. Walk soft and do not answer.', { deepest: 5 }],
      ['I let Duff pick the song. I take the watch, Duff takes the noise. Neither of us sleeps alone.', { mood: 'delighted', rescued: 'duff', after: 5 }],
    ],
    react: {
      die_monster: 'You walked into its patch. There are tracks. There are always tracks.',
      die_trap: 'The flagstone that sits a hair proud. Look for that one. Please.',
      die_boss: 'You went in the front. Nothing that size expects you to have looked first.',
      deepest: 'Tell me the shape of it. Left turns, right turns, anything. I am drawing.',
      boss: 'I felt that one fall from up here. The birds got up all at once.',
      victory: 'I have been listening for an hour. Nothing is coming. I do not know what to do with that.',
      recall: 'You knew when to leave. That is most of scouting. The rest is shoes.',
      portal: 'Your door is still open. I can hear the floor you left. It is waiting quietly.',
      neighbor: ['tavern', 'The tavern is up. Very well. If I am not on the tower, I am not at the tavern either.'],
      wish: 'You did that for me? Huh. I did not hear you planning it.',
    },
    camping: [
      'I sleep with my boots on. It is not about you.',
      'Somewhere high. I am not asking for comfortable.',
      'I counted everyone twice tonight. Number held. Good number.',
    ],
    settled: [
      'Wind from the south. Smells like wet stone and somebody frying something.',
      'Nothing moving on the ridge. I will look again in a moment.',
      'Check behind doors. I should not have to say it.',
    ],
    content: [
      'Good tower. It creaks on the third rung, which means nobody sneaks up.',
      'I drew the river today. It stayed where I drew it.',
      'You whistle when you come home. Keep doing that. I can tell it is you.',
    ],
    delighted: [
      'I came down for no reason. Look at that. No reason at all.',
      'The map is filling in. I put you on it. Small, but there.',
      'Sat with my back to the stairs for a whole meal. Do not make it a thing.',
    ],
  },
  mira: {
    first: 'Mira. Alchemist. Hold still, you are a little bit poisoned. There. You are welcome.',
    arrival: [
      ['Narrator', 'Mira arrives talking, mid-sentence, about a kettle left on.'],
      ['Mira', 'It will have boiled dry. It will have boiled dry years ago, will it not?'],
      ['Mira', 'Well. I will need a new kettle, and somewhere to be careless with it.'],
    ],
    gift: [
      ['Mira', 'I have doubled the dose without doubling the taste. This was the hard part.'],
      ['Mira', 'Drink. If your ears ring, that is normal. If they sing, come back.'],
    ],
    story: [
      ['I labeled my bottles, you know. All of them. The labels came back blank, the contents did not.'],
      ['A roof, a flame, a shelf out of reach of fools. I could weep. I might bottle it.', { housed: true }],
      ['Lena has noticed nothing about the feverleaf. I have been very subtle for years.', { rescued: 'lena' }],
      ['A basket on my step: feverleaf, roots washed. No note. Lena is terribly unsubtle.', { rescued: 'lena', returns: 3, after: 3 }],
      ['Kael says my kettle handles were wrong. Kael made them. We are not discussing it.', { rescued: 'kael' }],
      ['I brewed something for Lena, for the bad nights. Lena said what bad nights. Then took it.', { mood: 'content', rescued: 'lena', after: 4 }],
      ['The deep moss grows toward voices. Bring me some. Do not talk to it on the way.', { deepest: 6 }],
      ['Lena and I planted one bed together. We argued about spacing all day. A perfect day.', { mood: 'delighted', after: 6 }],
    ],
    react: {
      die_monster: 'Bitten, clawed or chewed? It matters for the poultice. You do not remember. All three, then.',
      die_trap: 'Those needles are old. The stuff on them is older. Fascinating. Sorry. Sit.',
      die_boss: 'You were nearly a stain. I have a recipe for stains, and one for nearly.',
      deepest: 'What color was the air? Do not say "dark". Dark what?',
      boss: 'You beat it! Did you bring any of it back? Teeth? Bile? No? Nobody ever thinks of bile.',
      victory: 'It is over and you are whole. I made something fizzy. It has no medical purpose.',
      recall: 'The draught worked! I mean, of course the draught worked. Look how attached you are.',
      portal: 'I dropped a petal into your portal and it came back a bud. I need a chair.',
      neighbor: ['farm', 'Lena has broken ground. Feverleaf season, then. I shall be borrowing quietly.'],
      wish: 'Oh, you did it. I wrote it down so I would not forget to be grateful. Page one.',
    },
    camping: [
      'I am distilling in a boot. Please do not ask whose.',
      'Nothing I own is sterile, including the sterile cloth.',
      'A shelf. One single shelf. I would be a different person.',
    ],
    settled: [
      'Blue one heals, red one explodes. Or the reverse on alternate batches.',
      'You look pale. Is that your usual pale?',
      'If it smokes, that is fine. If it stops smoking, run.',
    ],
    content: [
      'Everything on the shelf has a label and nothing has bitten me since Tuesday.',
      'I remembered my mother\'s cough syrup. All of it. Honey, last.',
      'Take a spare. I like you better unbroken.',
    ],
    delighted: [
      'The whole street smells of mint. That was me, on purpose, for once.',
      'I invented something today that does nothing but taste nice. Scandalous.',
      'Sit, I will not poke you. I simply like the company.',
    ],
  },
  grist: {
    first: 'Grist. Miner. Forty years underground and that was the first time I did not care for it.',
    arrival: [
      ['Narrator', 'Grist comes up squinting and pats the doorframe of the shelter twice.'],
      ['Grist', 'Good timber. It will hold. ...Habit. Do not mind me.'],
    ],
    gift: [
      ['Grist', 'Put your hand on the wall. Feel that? Warm side has the good stuff.'],
      ['Narrator', 'Grist explains rock for longer than anyone has heard Grist talk about anything.'],
      ['Grist', 'There. Now you have it too. Do not waste it on looking at the floor.'],
    ],
    story: [
      ['Down there I heard picks. Kept time for them. Turned round and it was nobody.'],
      ['Shaft is sunk. Went down ten feet and came back up, to be sure up was still there.', { housed: true }],
      ['Lena gave me a look about the dust. I have not made any dust yet. That was credit.', { rescued: 'lena' }],
      ['Lena brought a pie to the shaft. To stop me coming near the barley. Effective, so far.', { rescued: 'lena', returns: 3, after: 3 }],
      ['I shored up Lena\'s root cellar. Did it at night. I will deny the whole thing.', { mood: 'content', rescued: 'lena', after: 4 }],
      ['Below the caves the rock has no grain. Rock has grain. Whatever that is, it was made.', { deepest: 7 }],
      ['Lena found the new props and said nothing. Set a second bowl out. I have been using it.', { mood: 'delighted', after: 5 }],
    ],
    react: {
      die_monster: 'Something in the dark had you. They do that. Go in with your back to stone.',
      die_trap: 'Tap before you step. Costs nothing. I tap the stairs up here.',
      die_boss: 'Big one. You do not fight a cave-in either. You pick your moment.',
      deepest: 'Deeper than my deepest, that. Was the air sweet? If it is sweet, turn round.',
      boss: 'Felt it through my boots. Good. One less thing walking about over my seams.',
      victory: 'The ground has stopped. It was always moving a little. You would not have known.',
      recall: 'Came up before the props gave. That is why old miners are old.',
      portal: 'A hole with no shoring. I do not approve. I put a stone by it in case.',
      neighbor: ['forge', 'Kael is at work. Now there is somebody to complain to about the quality of my iron.'],
      wish: 'You went and did it. Well. Huh. I will find you something shiny.',
    },
    camping: [
      'I have dug a small hole to sleep in. Force of habit. It is very nice.',
      'Sky is too big. Somebody ought to prop it.',
      'Show me rock. Any rock. I will take a rude one.',
    ],
    settled: [
      'Iron is shy this week. It will come round.',
      'Mind the cart. It has no brake and strong views.',
      'Dust in my tea. Proper tea, at last.',
    ],
    content: [
      'Found a seam clean as a ruled line. Stood there grinning like a fool.',
      'My knees say dry weather. My knees are seldom asked, so write it down.',
      'You tap your feet before stairs now. Saw that.',
    ],
    delighted: [
      'Had supper above ground with the door open. Did not count the exits.',
      'Cut you a lucky stone. It is not lucky. It is a nice stone.',
      'Forty years of dark, and it turns out I am a morning sort.',
    ],
  },
  duff: {
    first: 'Duff! Barkeep. No bar, no beer, no chairs. Still open. What can I not get you?',
    arrival: [
      ['Narrator', 'Duff is halfway through a joke on the way up, and has been for some years.'],
      ['Duff', 'And the second goat says... hang on. Is that sky? Give me a minute.'],
      ['Duff', 'Right. I will need a roof, a barrel, and everyone. In that order.'],
    ],
    gift: [
      ['Duff', 'Put your money away. No. Away. I have decided you are the landlord\'s nephew.'],
      ['Narrator', 'Duff hangs one cup on a nail by the door and does not explain whose it was.'],
      ['Duff', 'Yours is the one next to it. It does not get taken down. Those are the rules.'],
    ],
    story: [
      ['I talked the whole time down there. Never stopped. Figured if I stopped, that was that.'],
      ['Doors open! First round is on the house. The house has not been consulted.', { housed: true }],
      ['Wren says I repeat the second verse. It is the good verse. You do not get it just the once.', { rescued: 'wren' }],
      ['Aldric came in to ask me to be quieter. Stayed till closing, writing down what I said.', { rescued: 'aldric' }],
      ['I sing low now, under the tower. Wren thinks I have not noticed Wren listening.', { rescued: 'wren', returns: 3, after: 3 }],
      ['Aldric wants the names of my regulars. I can do forty. There were forty-one.', { rescued: 'aldric', mood: 'content', after: 4 }],
      ['You keep coming back up those stairs. I have stopped holding my breath. Most of it.', { returns: 8 }],
      ['Forty-first was the piano player. Aldric wrote the name. We had one for Sam, and one more.', { mood: 'delighted', rescued: 'aldric', after: 6 }],
    ],
    react: {
      die_monster: 'You got eaten! Wonderful story. Terrible afternoon. Have a seat.',
      die_trap: 'Floor got you. It gets the best of us, usually around closing.',
      die_boss: 'Lost to the big one. Tell it again, only this time it was bigger.',
      deepest: 'Nobody has been that far and come back to my bar. Talk slowly. Aldric may want this.',
      boss: 'To the great big dead thing! And to whoever has to mop it!',
      victory: 'It is done? Then everybody drinks. Then everybody drinks to everybody.',
      recall: 'Early night! Sensible. I hate it, and I am proud of you.',
      portal: 'Your glowing door is bad for business. People keep waiting by it.',
      neighbor: ['market', 'Thessa has a stall up. I owe money already. It has been one morning.'],
      wish: 'You did that for old Duff? I am going to have something in my eye now.',
    },
    camping: [
      'I am serving river water in a tin. Ask for the vintage.',
      'A tavern is a state of mind. My mind would like a roof.',
      'Sit on that log. That log is the good table.',
    ],
    settled: [
      'What will it be? We have the brown one and the other brown one.',
      'Heard anything? No? Make something up, I am not fussy.',
      'Sweeping. It is mostly ceiling today.',
    ],
    content: [
      'Somebody laughed so hard they fell off a stool. I have waited so long for that noise.',
      'Got the fire just so. Stay, you look like somebody who forgets to sit.',
      'New batch. Lena says it is a waste of barley and had two.',
    ],
    delighted: [
      'Full house last night. I stood at the back and counted, and then had to step out.',
      'This chair is yours. I shoo people out of it. Loudly.',
      'Best town I ever lost and got back.',
    ],
  },
  bronk: {
    first: 'Bronk. Captain of the watch. I had a watch. Report: I lost it.',
    arrival: [
      ['Narrator', 'Bronk steps out, looks north, and keeps looking where a gate is not.'],
      ['Bronk', 'Two were posted there. I posted them.'],
      ['Bronk', 'Right. Nobody goes down those stairs untrained while I am standing.'],
    ],
    gift: [
      ['Bronk', 'Guard up. Higher. Now turn the shoulder, so it slides off you.'],
      ['Narrator', 'Bronk drills it until dusk, and stops one blow short of finishing the lesson.'],
      ['Bronk', 'That one I taught to two people at a gate. Now three know it.'],
    ],
    story: [
      ['I held a post down there. Could not tell you what post. Held it anyway.'],
      ['Barracks stands. Eight bunks. I made all eight. Old habit.', { housed: true }],
      ['Kael is back. Good smith. Terrible at pretending not to care where the work ends up.', { rescued: 'kael' }],
      ['Aldric asks what my two were called. Wants it written. I said later. It is later.', { rescued: 'aldric' }],
      ['Kael is forging something at odd hours. Right length for my arm. I am not asking.', { rescued: 'kael', returns: 3, after: 3 }],
      ['Hob and Annet. The north gate. Aldric wrote it, then read it back, slowly, without being asked.', { rescued: 'aldric', mood: 'content', after: 4 }],
      ['If you meet something down there in my colors, it may not know it is lost. Be quick. Be kind.', { deepest: 7 }],
      ['Kael gave me the sword. Said it was spare stock. There is no spare stock with my initial on it.', { mood: 'delighted', rescued: 'kael', after: 5 }],
    ],
    react: {
      die_monster: 'You were flanked. Doorways. Fight in doorways. Again tomorrow.',
      die_trap: 'No drill for a floor. Slow down. That is an order, and a request.',
      die_boss: 'You charged. I know you charged. You have a charging face.',
      deepest: 'Furthest anyone under my eye has gone. Sit. Eat. Then report.',
      boss: 'Commander down, on their side. Well struck. Do not let it make you stupid.',
      victory: 'Stand down. ...I have not said that in a long time. Stand down. All of it.',
      recall: 'Withdrawal in good order. Best words in the book. Nobody sings about them.',
      portal: 'An open door and no sentry. I will take the watch. Go when ready.',
      neighbor: ['library', 'A library, within earshot of my yard. Very well. We will shout politely.'],
      wish: 'Noted and appreciated. That is as much as a captain says. It was a lot.',
    },
    camping: [
      'I have the night watch. There is no roster. I am all of it.',
      'Slept sitting up. Properly. Like a professional.',
      'A yard, a roof, a rack. I ask little and I ask it loudly.',
    ],
    settled: [
      'Stretch first. You are not as young as you were this morning.',
      'Your left side is open. Has been all week.',
      'Bunks made. Nobody in them. Made anyway.',
    ],
    content: [
      'Good morning for it. No, I will not say for what. Pick up the stick.',
      'I caught myself humming one of Duff\'s. Strike that from the record.',
      'You came home on your own feet. Full marks.',
    ],
    delighted: [
      'No drill today. Sit. That is the drill.',
      'Slept lying down. Boots off. Do not tell the recruits, when there are recruits.',
      'Proud of you. There. Nobody will believe you.',
    ],
  },
  thessa: {
    first: 'Thessa. I sell things. You saved my life, so: five percent off. Today. Small items.',
    arrival: [
      ['Narrator', 'Thessa emerges clutching a ledger, and checks it before checking for injuries.'],
      ['Thessa', 'Forty customers owe me money. Do any of them still exist?'],
      ['Thessa', 'No matter. New town, new debts. Show me where to stand.'],
    ],
    gift: [
      ['Thessa', 'I have done the sums. Three times. I keep arriving at a discount.'],
      ['Thessa', 'It is for you only. If anybody asks, you drove a brutal bargain.'],
      ['Narrator', 'Thessa rules a line through one entry in the ledger. It is the longest one.'],
    ],
    story: [
      ['It tried to buy me, down there. Offered to let me keep my shop forever. I read the terms.'],
      ['Stall is open. First coin through the till I am keeping. Sentiment. Do not spread it about.', { housed: true }],
      ['Duff has a tab. Duff had a tab before. I remember the figure better than my own birthday.', { rescued: 'duff' }],
      ['Duff paid something. In bottle tops. I have entered them at face value, which is none.', { rescued: 'duff', returns: 3, after: 3 }],
      ['Aldric found my old ledger page. Half the names were credit I never meant to collect.', { rescued: 'aldric', mood: 'content' }],
      ['The stuff from deep down has no price tag and no maker. Somebody missed it. Pay accordingly.', { deepest: 7 }],
      ['I burned the Duff page. Duff cried. I said it was a clerical matter, and Duff cried harder.', { mood: 'delighted', rescued: 'duff', after: 4 }],
    ],
    react: {
      die_monster: 'You died with stock on you. Bought stock. I am trying not to take it personally.',
      die_trap: 'Lost everything to a floor tile. We must talk about insurance, which I have just invented.',
      die_boss: 'That creature owes you nothing, and you gave it the lot. Poor business.',
      deepest: 'Further than ever! Did you see anything lying about, unclaimed, heavy, gold-colored?',
      boss: 'A big kill. I could sell the story twice before supper. I shall.',
      victory: 'You won. I have marked everything up in celebration. Joking. Mostly down.',
      recall: 'Home with your pockets full. My favorite kind of person.',
      portal: 'A door that goes two ways is a trade route. Just saying. Just thinking.',
      neighbor: ['tavern', 'Duff is pouring again. Thirsty people make loose purses. Bless that loud soul.'],
      wish: 'A promise kept, unprompted. I do not know where to enter that. Under assets.',
    },
    camping: [
      'My shop is currently a blanket. A very exclusive blanket.',
      'I sold Lena a pebble this morning. I need a counter before I get worse.',
      'Location, location, and at present, none.',
    ],
    settled: [
      'Looking is free. For now. I am reviewing that.',
      'Fresh in today. Do not ask from where.',
      'Count your change. I have. Count it anyway.',
    ],
    content: [
      'Good takings. Better, somebody stopped just to chat. No sale. Did not mind.',
      'I gave a child a ribbon. There is no child yet. I set it aside.',
      'You have a good eye now. It is costing me.',
    ],
    delighted: [
      'I closed early to watch the sunset. Lost four coins. Worth perhaps five.',
      'There is a drawer with your name. Things I thought you would like.',
      'Richest I have ever been, and the till is half empty.',
    ],
  },
  aldric: {
    first: 'Aldric. I keep the records. Kept. Tell me the date, and be gentle about the year.',
    arrival: [
      ['Narrator', 'Aldric surfaces holding a blank book, and turns the pages in case that changed.'],
      ['Aldric', 'Every word gone. Twenty-two years of words.'],
      ['Aldric', 'Well. I remember roughly a third. A pen, please. Quickly.'],
    ],
    gift: [
      ['Aldric', 'I have annotated your last several mistakes. Affectionately. In the margins.'],
      ['Narrator', 'The book is thick. A good deal of it is about you, in very small handwriting.'],
      ['Aldric', 'Read it before you sleep. You will learn faster. I did.'],
    ],
    story: [
      ['I recited the parish rolls down there, to stay somebody. I lost my place at the letter M.'],
      ['Shelves. Empty, level, mine. I have filed the one book under all the headings.', { housed: true }],
      ['Duff is extremely audible. I have begun a formal complaint. It is mostly lyrics so far.', { rescued: 'duff' }],
      ['Duff remembers who sat where on feast night. I had lost that entirely. I bought Duff a drink.', { rescued: 'duff', returns: 3, after: 3 }],
      ['Sable dictates in the dead of night. Dates that have not happened. I file them separately.', { rescued: 'sable' }],
      ['A page says the thing below was a king. It does not say anybody ever visited.', { deepest: 7 }],
      ['Duff talks, I write, neither of us pretends it is a complaint any longer.', { rescued: 'duff', mood: 'content', after: 4 }],
      ['Chapter one is done. It opens with Duff. Do not tell Duff, the noise would be unbearable.', { mood: 'delighted', after: 7 }],
    ],
    react: {
      die_monster: 'I have recorded your death. Under "temporary". It is a new heading.',
      die_trap: 'The builders\' notes mention those traps. I remember the notes now. Late. Apologies.',
      die_boss: 'What did it look like? While it is fresh. I am sorry. While it is fresh, though.',
      deepest: 'Nobody has written about that depth and survived the sentence. Sit. Dictate.',
      boss: 'A great foe felled. I have given you an adjective. Only one, do not be greedy.',
      victory: 'I have written "and then it was over" and crossed out "over" twice. What is the word?',
      recall: 'A timely retreat. The histories are short of them, and full of the other kind.',
      portal: 'That aperture violates three texts. I have not been this happy in years.',
      neighbor: ['shrine', 'Sable has a shrine. Splendid. Somebody to check my margins at unreasonable hours.'],
      wish: 'You remembered what I asked. That is, professionally speaking, the nicest thing.',
    },
    camping: [
      'I am cataloguing pebbles. I want it understood that this is a cry for help.',
      'Paper dislikes dew. So do I.',
      'A desk would be nice. A door on the room would be nicer.',
    ],
    settled: [
      'Is it "Hollowmere" with one L or two? It was two. It came back with two. Good.',
      'Return your books. There is one book. Return it.',
      'Do go on. I am listening with my pen.',
    ],
    content: [
      'I recovered a whole recipe for ink today, using ink I had not yet made. Do not ask.',
      'The shelves are beginning to sag. Glorious.',
      'I wrote your name in the roll of residents. It seemed overdue.',
    ],
    delighted: [
      'I closed the book at noon and went outdoors. Deliberately.',
      'Duff sang and I did not lose my place. I believe I hummed.',
      'Forty-one lines in the register, and ink to spare.',
    ],
  },
  sable: {
    first: 'Sable. You were going to ask if I am all right. Ask anyway. It is nice to be asked.',
    arrival: [
      ['Narrator', 'Sable walks up the stairs with eyes shut, and misses none of them.'],
      ['Sable', 'It asked me to stay. Very politely. It has had a long time to practice.'],
      ['Sable', 'I said I had people waiting. I did not know if that was true. Thank you.'],
    ],
    gift: [
      ['Sable', 'Breathe in. Keep a little back. No, keep it. Do not spend that one.'],
      ['Sable', 'When you need it, it will be there. Once. I have checked.'],
    ],
    story: [
      ['It is not angry down there. I would prefer angry. Angry gets tired.'],
      ['The candle stands straight here. So it is listening somewhere else tonight.', { housed: true }],
      ['Wren hears things a moment after I do. Wren finds this very irritating. I find it company.', { rescued: 'wren' }],
      ['Aldric asked if the future can be filed. I said under F. Aldric wrote it down.', { rescued: 'aldric' }],
      ['I did not hear anything last night. I sat up with Wren, who listened so I did not have to.', { rescued: 'wren', returns: 3, after: 3 }],
      ['At the bottom there is a chair, and it is turned to face the stairs. Has been for a long while.', { deepest: 8 }],
      ['Wren asked what I see for the two of us. Breakfast. Mostly burnt. I am looking forward to it.', { mood: 'delighted', rescued: 'wren', after: 5 }],
      ['When you go all the way down, do not only fight it. Let it see somebody came.', { deepest: 9 }],
    ],
    react: {
      die_monster: 'I saw teeth. I did not say. You would have gone regardless, and walked stiffly.',
      die_trap: 'It remembers where every foot has fallen. Step somewhere new.',
      die_boss: 'You were very brave for almost the whole of it.',
      deepest: 'It noticed you. Not with anger. It shifted over, as if making room.',
      boss: 'One fewer voice holding its door. I slept an extra hour.',
      victory: 'It is not alone and it is not keeping anyone. I did not see that one coming. Lovely.',
      recall: 'You stepped out of the story halfway. It is allowed. It is holding your place.',
      portal: 'Something is looking up through your door. Curious, I think. Wave or do not.',
      neighbor: ['library', 'Aldric has a library. Good. Some of this should be written by a steadier hand.'],
      wish: 'I knew you would. I was still pleased. That is the trick of it.',
    },
    camping: [
      'The stars are fine. There are just so many, and they all have remarks.',
      'You will place my shrine somewhere quiet. I have not seen this. I am asking.',
      'I am not asleep. I am listening with my eyes shut.',
    ],
    settled: [
      'Somebody will drop a cup at noon. Let them. It was a bad cup.',
      'Still water today. Faces in it. All ones we know.',
      'You will be careful. Or you will not. I put a candle out for either.',
    ],
    content: [
      'No omens. I checked twice. I am having a bun.',
      'I laughed before Duff finished. I did wait afterwards, out of manners.',
      'Your shadow is all the right shape. Good.',
    ],
    delighted: [
      'I did not look ahead today. I wanted the surprise.',
      'This is the part I used to see in the dark. It is warmer than it looked.',
      'Stay a little. Not for a reason.',
    ],
  },
};

const RESTORATION_SCENES = {
  25: [
    ['Narrator', 'Smoke goes up from more than one chimney. A bird tries the eaves and stays.'],
    ['Lena', 'That is washing on a line. Whose? ...Does not matter. Somebody has washing.'],
    ['Kael', 'Somebody is going to want a hinge. I can feel it coming.'],
  ],
  50: [
    ['Narrator', 'Half the old streets have feet on them again. The grass is losing the argument.'],
    ['Wren', 'I walked from one end to the other and somebody said good morning. Twice.'],
    ['Mira', 'People are catching colds. Ordinary ones! I have never been so pleased.'],
    ['Lena', 'Set more places.'],
  ],
  75: [
    ['Narrator', 'At dusk the windows come on one after another, and nobody has to count them.'],
    ['Grist', 'Ground has gone quiet under the square. Like it is holding something in.'],
    ['Duff', 'Then we will be loud on top of it. Come on. Louder than that.'],
  ],
  100: [
    ['Narrator', 'Supper. One long table down the middle of the street, and every place is taken.'],
    ['Aldric', 'The register, last entry, amended. All present. I have checked it three times.'],
    ['Lena', 'Say the name of who you are cooking for. That was the rule. So. All of you.'],
    ['Narrator', 'The ground hums during grace. Nobody laughs. Duff sets a bowl down by the stairs.'],
    ['Sable', 'Listen. It is not taking anything. It is only keeping us company.'],
    ['Narrator', 'By morning the bowl is empty, washed, and put back very carefully.'],
  ],
};

const DIALOGUE_REACTIONS = ['die_trap', 'die_monster', 'die_boss', 'deepest', 'boss', 'victory', 'recall', 'portal', 'neighbor', 'wish'];

function dialogueEntry(table, key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
}

function dialogueBeats(beats) {
  return (beats || []).map(([speaker, text]) => ({ speaker, text }));
}

export function getVillagerScript(id) {
  const script = dialogueEntry(VILLAGER_SCRIPTS, id);
  if (!script) return [];
  const lines = [
    { id: `${id}_first`, text: script.first, kind: 'first', when: {} },
    { id: `${id}_gift`, text: script.gift[0][1], kind: 'gift', when: {} },
  ];
  script.story.forEach(([text, gate = {}], i) => {
    const when = { ...gate };
    if (gate.after) when.after = `${id}_s${gate.after}`;
    lines.push({ id: `${id}_s${i + 1}`, text, kind: 'story', when });
  });
  // array order is reaction priority
  for (const trigger of DIALOGUE_REACTIONS) {
    const entry = script.react[trigger];
    const [built, text] = trigger === 'neighbor' ? entry : [undefined, entry];
    lines.push({ id: `${id}_r_${trigger}`, text, kind: 'reactive', when: built ? { trigger, built } : { trigger } });
  }
  for (const mood of DIALOGUE_MOODS) {
    script[mood].forEach((text, i) => {
      lines.push({ id: `${id}_f_${mood}_${i + 1}`, text, kind: 'filler', when: { mood } });
    });
  }
  return lines;
}

export function getArrivalScene(id) {
  return dialogueBeats(dialogueEntry(VILLAGER_SCRIPTS, id)?.arrival);
}

// said once after the first rescue: where materials come from, build, wishes
const ONBOARD_LINES = {
  lena: [
    'A farm takes {cost}. You will not find that up here. The things below carry it, and every floor you clear turns some up.',
    'Bring it home, open Build and put me somewhere sunny. Then ask me about home. Every wish you grant, more of the town comes back.',
  ],
  kael: [
    'No forge without {cost}. It is all below now: kill what carries it, clear floors, haul it up.',
    'Then open Build and set my forge down. After, ask me about home. Do right by me and the town gets more of itself back.',
  ],
  any: [
    'I remember how to build it: {cost}. That lies below, on whatever you kill and on every floor you clear.',
    'Open Build when you have it. Once I am settled, ask me about home. Every wish granted brings more of the town back.',
  ],
};

export function getOnboardingScene(id) {
  const def = dialogueEntry(VILLAGER_DEFS, id);
  if (!def) return [];
  const cost = Object.entries(BUILDING_DEFS[def.building].costs[0]).map(([k, n]) => `${n} ${k}`).join(' and ');
  return (ONBOARD_LINES[id] || ONBOARD_LINES.any).map(text => ({ speaker: def.name, text: text.replace('{cost}', cost) }));
}

export function getGiftScene(id) {
  return dialogueBeats(dialogueEntry(VILLAGER_SCRIPTS, id)?.gift);
}

export function getRestorationScene(percent) {
  if (!Number.isFinite(percent)) return [];
  const reached = [100, 75, 50, 25].find(step => percent >= step);
  return dialogueBeats(RESTORATION_SCENES[reached]);
}

// which reaction triggers the last run and town changes have set off
function dialogueTriggers(ctx, metCount) {
  const found = {};
  const cause = typeof ctx.lastCause === 'string' ? ctx.lastCause : '';
  const won = ctx.victory === true || cause === 'Victory';
  // recalling or abandoning is not dying
  if (cause && !won && !ctx.viaRecall && !/^(abandoned|recall)/i.test(cause)) {
    if (/trap/i.test(cause)) found.die_trap = true;
    else if (DIALOGUE_BOSS_NAMES.test(cause)) found.die_boss = true;
    else found.die_monster = true;
  }
  found.deepest = Boolean(ctx.newDeepest);
  found.boss = Boolean(ctx.bossKilled);
  found.victory = won;
  found.recall = Boolean(ctx.viaRecall);
  found.portal = Boolean(ctx.portalOpen);
  found.wish = metCount > 0;
  return found;
}

function dialogueGateOpen(when, state) {
  if (when.after && !state.seen.includes(when.after)) return false;
  if (when.returns && !(state.returns >= when.returns)) return false;
  if (when.deepest && !(state.deepest >= when.deepest)) return false;
  if (when.housed && !state.housed) return false;
  if (when.rescued && !state.villagers[when.rescued]) return false;
  if (when.mood && DIALOGUE_MOODS.indexOf(state.mood) < DIALOGUE_MOODS.indexOf(when.mood)) return false;
  return true;
}

// the save's villager record, or null when unknown or not yet rescued
function dialogueRecord(save, id) {
  if (!save || typeof save !== 'object' || !dialogueEntry(VILLAGER_DEFS, id)) return null;
  const town = getTown(save);
  const record = dialogueEntry(town.villagers, id);
  return record ? { town, record } : null;
}

function dialogueCount(value, fallback) {
  const own = Number.isFinite(value) ? value : 0;
  return Math.max(own, Number.isFinite(fallback) ? fallback : 0);
}

// choosing never changes the save; the caller reports back with markLineSeen
export function pickVillagerLine(save, id, context) {
  const found = dialogueRecord(save, id);
  if (!found) return null;
  const { town, record } = found;
  const ctx = context && typeof context === 'object' ? context : {};
  const status = getVillagerStatus(save, id);
  const seen = Array.isArray(record.seen) ? record.seen : [];
  const state = {
    seen,
    villagers: town.villagers,
    housed: Boolean(status.housed),
    mood: DIALOGUE_MOODS.includes(status.mood) ? status.mood : 'camping',
    returns: dialogueCount(ctx.returns, town.deeds?.returns),
    deepest: dialogueCount(ctx.deepest, town.deeds?.deepest),
  };
  const lines = getVillagerScript(id);
  const unseen = lines.filter(l => !seen.includes(l.id));
  const triggers = dialogueTriggers(ctx, status.metCount);
  const built = Array.isArray(ctx.newlyBuilt) ? ctx.newlyBuilt : [ctx.newlyBuilt];

  const line = unseen.find(l => l.kind === 'first' && !record.met)
    || unseen.find(l => l.kind === 'gift' && record.gift)
    || unseen.find(l => l.kind === 'reactive'
      && (l.when.trigger === 'neighbor' ? built.includes(l.when.built) : triggers[l.when.trigger]))
    || unseen.find(l => l.kind === 'story' && dialogueGateOpen(l.when, state));
  if (line) return { id: line.id, text: line.text, kind: line.kind };

  const pool = lines.filter(l => l.kind === 'filler' && l.when.mood === state.mood && l.id !== ctx.lastFillerId);
  const roll = typeof ctx.rng === 'function' ? ctx.rng() : Math.random();
  const index = Number.isFinite(roll) ? Math.min(pool.length - 1, Math.max(0, Math.floor(roll * pool.length))) : 0;
  return { id: pool[index].id, text: pool[index].text, kind: 'filler' };
}

export function hasNewLine(save, id, context) {
  const line = pickVillagerLine(save, id, context);
  return Boolean(line) && line.kind !== 'filler';
}

export function markLineSeen(save, id, lineId) {
  const found = dialogueRecord(save, id);
  if (!found) return false;
  const line = getVillagerScript(id).find(l => l.id === lineId);
  if (!line || line.kind === 'filler') return false;
  const { record } = found;
  if (!Array.isArray(record.seen)) record.seen = [];
  if (!record.seen.includes(lineId)) record.seen.push(lineId);
  if (line.kind === 'first') record.met = true;
  return true;
}
