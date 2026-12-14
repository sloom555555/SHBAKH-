const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.SHBAKH_DATA_DIR || path.join(__dirname, '..', 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');

const BUILTIN_NETWORK_APPS = [
  {
    id: 'tiktok',
    name: 'TikTok — تيك توك',
    category: 'social',
    icon: 'music',
    wildcards: [
      '*tiktok*', '*byteoversea*', '*ibytedtos*', '*ibyteimg*', '*ipstatp*',
      '*muscdn*', '*musical.ly*', '*ttlivecdn*', '*ttwstatic*', '*bytedapm*',
      '*bytegecko*', '*sgsnssdk*', '*tiktokv*', '*tiktokcdn*'
    ],
    runDomains: [
      'tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'tiktokv.com',
      'api16-normal-c-alisg.tiktokv.com', 'api22-normal-c-alisg.tiktokv.com',
      'api16-core-c-alisg.tiktokv.com', 'mon.tiktokv.com', 'log.byteoversea.com',
      'musical.ly', 'byteoversea.com', 'ibyteimg.com', 'ibytedtos.com',
      'pstatp.com', 'tik-tokapi.com', 'sgsnssdk.com'
    ],
    downloadDomains: [
      'tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'ttwstatic.com',
      'v16-webapp.tiktok.com', 'v16m.tiktokcdn.com', 'muscdn.com', 'ttlivecdn.com'
    ],
    dedicatedSubnets: [
      { ip: '212.215.137.0', mask: 1 },
      { ip: '212.215.138.0', mask: 1 },
      { ip: '161.117.0.0', mask: 2 },
      { ip: '47.246.0.0', mask: 2 },
      { ip: '2.20.242.0', mask: 1 },
      { ip: '94.97.229.0', mask: 1 },
      { ip: '94.97.233.0', mask: 1 },
      { ip: '94.97.239.0', mask: 1 }
    ],
    subFeatures: [
      {
        id: 'live',
        label: 'حظر البثوث المباشرة فقط (TikTok LIVE)',
        domains: [
          'webcast.tiktok.com', 'webcast.tiktokv.com', 'webcast.tiktokv.eu', 'webcast.us.tiktokv.com',
          'webcast16-normal-c-alisg.tiktokv.com', 'webcast16-normal-alisg.tiktokv.com',
          'webcast19-normal-c-alisg.tiktokv.com', 'webcast22-normal-c-alisg.tiktokv.com',
          'webcast31-normal-alisg.tiktokv.com', 'webcast16-ws-alisg.tiktokv.com',
          'webcast16-ws-c-alisg.tiktokv.com', 'webcast22-ws-alisg.tiktokv.com',
          'webcast16-normal-no1a.tiktokv.eu', 'webcast16-normal-useast5.tiktokv.us',
          'live-backstage.tiktok.com', 'ttlivecdn.com', 'bytefcdn.com', 'bytefcdn-oversea.com',
          'bytefcdn-ttpeu.com', 'pull-f5-sg01.tiktokcdn.com', 'pull-f5-va01.tiktokcdn.com',
          'pull-f5-tt01.fcdn.eu.tiktokcdn.com', 'pull-f5-tt02.fcdn.eu.tiktokcdn.com',
          'pull-f5-tt03.fcdn.eu.tiktokcdn.com', 'pull-f5-tt01.tiktokcdn-eu.com',
          'pull-f5-tt02.tiktokcdn-eu.com', 'pull-f5-mus.pstatp.com',
          'pull-flv-l1-sg01.tiktokcdn.com', 'pull-cmaf-f16-tt01.tiktokcdn.com',
          'dig.bdurl.net', 'dm.toutiao.com'
        ],
        wildcards: [
          '*webcast*', '*ttlivecdn*', '*bytefcdn*', '*quic-webcast*',
          '*pull-flv*', '*pull-hls*', '*push-rtmp*', '*pull-f5*', '*pull-q5*',
          '*pull-cmaf*', '*pull-lls*', '*live-backstage*tiktok*', '*bdurl.net*'
        ],
        dedicatedSubnets: [
          { ip: '98.98.254.0', mask: 1 },
          { ip: '154.93.65.0', mask: 1 },
          { ip: '71.18.87.0', mask: 1 },
          { ip: '71.18.215.0', mask: 1 },
          { ip: '71.18.147.0', mask: 1 },
          { ip: '143.42.210.0', mask: 1 },
          { ip: '172.234.190.0', mask: 1 },
          { ip: '34.149.93.0', mask: 1 },
          { ip: '8.233.134.0', mask: 1 },
          { ip: '153.43.93.0', mask: 1 },
          { ip: '157.185.128.0', mask: 1 },
          { ip: '138.113.188.0', mask: 1 },
          { ip: '37.19.194.0', mask: 1 },
          { ip: '2.20.110.0', mask: 1 },
          { ip: '43.109.149.0', mask: 1 },
          { ip: '163.181.81.0', mask: 1 }
        ]
      },
      {
        id: 'messages',
        label: 'حظر الرسائل والخاص فقط (Direct)',
        domains: [
          'im-api.tiktok.com', 'im-api.tiktokv.com', 'im-api-va.tiktok.com', 'im-api-sg.tiktok.com',
          'im-api-alisg.tiktokv.com', 'im-va.tiktokv.com', 'im-sg.tiktokv.com',
          'imapi-16.tiktokv.com', 'imapi-mu.isnssdk.com',
          'im16-normal-c-alisg.tiktokv.com', 'im16-normal-alisg.tiktokv.com',
          'im19-normal-c-alisg.tiktokv.com', 'im22-normal-c-alisg.tiktokv.com',
          'im31-normal-alisg.tiktokv.com', 'im16-normal-no1a.tiktokv.eu',
          'im16-normal-useast5.tiktokv.us', 'im16-ws-alisg.tiktokv.com',
          'im16-ws-c-alisg.tiktokv.com', 'frontier-va.tiktokv.com', 'frontier-sg.tiktokv.com',
          'frontier-alisg.tiktokv.com', 'frontier16-alisg.tiktokv.com', 'frontier22-alisg.tiktokv.com',
          'ws16-normal-c-alisg.tiktokv.com', 'ws16-normal-alisg.tiktokv.com',
          'dig.bdurl.net', 'dm.toutiao.com'
        ],
        wildcards: [
          '*im-api*', '*imapi*', '*im16-*', '*im19-*', '*im22-*', '*im31-*',
          '*im-va*', '*im-sg*', '*frontier*tiktok*', '*frontier*byteoversea*',
          '*ws16-*tiktokv*', '*ws22-*tiktokv*', '*bdurl.net*'
        ],
        dedicatedSubnets: [
          { ip: '130.44.212.0', mask: 1 },
          { ip: '94.97.228.0', mask: 1 },
          { ip: '94.97.239.0', mask: 1 },
          { ip: '94.97.232.0', mask: 1 },
          { ip: '94.97.229.0', mask: 1 },
          { ip: '94.97.233.0', mask: 1 },
          { ip: '87.109.45.0', mask: 1 },
          { ip: '23.213.158.0', mask: 1 },
          { ip: '43.109.149.0', mask: 1 },
          { ip: '163.181.81.0', mask: 1 }
        ]
      }
    ]
  },
  {
    id: 'youtube',
    name: 'YouTube — يوتيوب',
    category: 'video',
    icon: 'play',
    wildcards: ['*youtube*', '*youtu.be*', '*googlevideo*', '*ytimg*', '*ggpht*'],
    runDomains: [
      'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be',
      'youtubei.googleapis.com', 'youtube.googleapis.com', 's.youtube.com',
      'ytimg.com', 'i.ytimg.com', 'youtubekids.com', 'jnn-pa.googleapis.com'
    ],
    downloadDomains: [
      'googlevideo.com', 'rr1---sn-4g5ednsd.googlevideo.com',
      'rr2---sn-4g5ednsd.googlevideo.com', 'yt3.ggpht.com'
    ],
    subFeatures: [
      {
        id: 'restricted',
        label: 'تقييد المحتوى وإخفاء التعليقات (الوضع الآمن الرسمي)',
        cnameVip: '216.239.38.120',
        domains: ['www.youtube.com', 'm.youtube.com', 'youtubei.googleapis.com', 'youtube.googleapis.com', 'www.youtube-nocookie.com']
      },
      {
        id: 'live_chat',
        label: 'حظر البثوث المباشرة ومحادثات البث',
        domains: ['yt3.ggpht.com', 'studio.youtube.com'],
        wildcards: ['*manifest.googlevideo.com*', '*live*googlevideo*']
      }
    ]
  },
  {
    id: 'instagram',
    name: 'Instagram — إنستغرام',
    category: 'social',
    icon: 'camera',
    wildcards: ['*instagram*', '*cdninstagram*', '*igsonar*'],
    runDomains: [
      'instagram.com', 'www.instagram.com', 'i.instagram.com', 'graph.instagram.com',
      'ig.me', 'edge-chat.instagram.com', 'instagram.c10r.facebook.com'
    ],
    downloadDomains: ['cdninstagram.com', 'scontent.cdninstagram.com', 'video.cdninstagram.com'],
    dedicatedSubnets: [
      { ip: '157.240.0.0', mask: 2 },
      { ip: '31.13.0.0', mask: 2 },
      { ip: '57.144.0.0', mask: 2 },
      { ip: '185.60.216.0', mask: 1 }
    ],
    subFeatures: [
      {
        id: 'reels_live',
        label: 'حظر مقاطع الفيديو والريلز والبثوث فقط',
        domains: ['edge-chat.instagram.com', 'video.cdninstagram.com', 'rupload.facebook.com'],
        wildcards: ['*video*cdninstagram*', '*live*instagram*']
      },
      {
        id: 'dms',
        label: 'حظر الرسائل المباشرة والمكالمات فقط',
        domains: ['edge-mqtt.facebook.com', 'mqtt-mini.facebook.com', 'edge-chat.instagram.com'],
        wildcards: ['*edge-chat.instagram*', '*mqtt*facebook*']
      }
    ]
  },
  {
    id: 'snapchat',
    name: 'Snapchat — سناب شات',
    category: 'social',
    icon: 'message',
    wildcards: ['*snapchat*', '*sc-cdn*', '*sc-gw*', '*snapkit*', '*sc-prod*', '*sc-jpl*', '*snap-dev*'],
    runDomains: [
      'snapchat.com', 'app.snapchat.com', 'gcp.api.snapchat.com',
      'aws.api.snapchat.com', 'us-east1-aws.api.snapchat.com', 'eu-central-1-aws.api.snapchat.com',
      'mvm.snapchat.com', 'pro-accounts.snapchat.com', 'gtq.sct.sc-prod.net',
      'sc-cdn.net', 'snapkit.com', 'sc-prod.net'
    ],
    downloadDomains: ['sc-gw.com', 'bolt-gcdn.sc-cdn.net', 'cf-st.sc-cdn.net'],
    dedicatedSubnets: [
      { ip: '34.149.46.0', mask: 1 },
      { ip: '34.149.130.0', mask: 1 },
      { ip: '35.190.43.0', mask: 1 },
      { ip: '35.190.22.0', mask: 1 },
      { ip: '35.241.16.0', mask: 1 },
      { ip: '63.33.33.0', mask: 1 },
      { ip: '44.202.21.0', mask: 1 },
      { ip: '3.163.250.0', mask: 1 }
    ],
    subFeatures: [
      {
        id: 'spotlight',
        label: 'حظر منصة الأضواء واكتشف (Spotlight & Discover)',
        domains: ['discover.snapchat.com', 'bolt-gcdn.sc-cdn.net', 'cf-st.sc-cdn.net'],
        wildcards: ['*bolt-gcdn*sc-cdn*', '*discover*snapchat*'],
        dedicatedSubnets: [{ ip: '3.163.250.0', mask: 1 }]
      },
      {
        id: 'calls',
        label: 'حظر المكالمات الصوتية والمرئية فقط',
        domains: ['duplex.snapchat.com', 'addlive.io'],
        wildcards: ['*addlive*', '*duplex.snapchat*']
      }
    ]
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp — واتساب',
    category: 'social',
    icon: 'phone',
    wildcards: ['*whatsapp*', '*wa.me*'],
    runDomains: ['whatsapp.com', 'web.whatsapp.com', 'whatsapp.net', 'g.whatsapp.net', 'v.whatsapp.net', 'e1.whatsapp.net', 'e2.whatsapp.net', 'wa.me'],
    downloadDomains: ['mmg.whatsapp.net', 'pps.whatsapp.net', 'media.whatsapp.net', 'cdn.whatsapp.net'],
    dedicatedSubnets: [
      { ip: '57.144.121.0', mask: 1 },
      { ip: '157.240.196.0', mask: 1 },
      { ip: '31.13.69.0', mask: 1 },
      { ip: '185.60.216.0', mask: 1 }
    ],
    subFeatures: [
      {
        id: 'media',
        label: 'حظر الصور والفيديو والصوتيات (إبقاء الرسائل النصية)',
        domains: ['mmg.whatsapp.net', 'media.whatsapp.net', 'pps.whatsapp.net', 'cdn.whatsapp.net'],
        wildcards: ['*mmg.whatsapp*', '*media*whatsapp*']
      },
      {
        id: 'calls',
        label: 'حظر مكالمات واتساب فقط',
        domains: ['dit.whatsapp.net'],
        wildcards: ['*dit.whatsapp*']
      }
    ]
  },
  {
    id: 'telegram',
    name: 'Telegram — تيليجرام',
    category: 'social',
    icon: 'send',
    wildcards: ['*telegram*', '*telesco.pe*', '*tg.dev*'],
    runDomains: ['telegram.org', 'web.telegram.org', 't.me', 'core.telegram.org', 'telegram.me'],
    downloadDomains: ['cdn-telegram.org', 'telegram-cdn.org', 'telesco.pe'],
    dedicatedSubnets: [
      { ip: '149.154.0.0', mask: 2 },
      { ip: '91.108.0.0', mask: 2 },
      { ip: '95.161.64.0', mask: 1 }
    ],
    subFeatures: [
      {
        id: 'media',
        label: 'حظر تحميل الفيديوهات والملفات الكبيرة فقط',
        domains: ['cdn-telegram.org', 'cdn1.telegram-cdn.org', 'cdn4.telegram-cdn.org', 'cdn5.telegram-cdn.org', 'telesco.pe'],
        wildcards: ['*telegram-cdn*', '*cdn-telegram*', '*telesco.pe*']
      }
    ]
  },
  {
    id: 'twitter',
    name: 'X (Twitter) — إكس',
    category: 'social',
    icon: 'hash',
    wildcards: ['*twitter*', '*twimg*', '*pscp.tv*', '*periscope*'],
    runDomains: ['x.com', 'www.x.com', 'api.x.com', 'twitter.com', 'api.twitter.com', 't.co', 'abs.twimg.com'],
    downloadDomains: ['twimg.com', 'pbs.twimg.com', 'video.twimg.com'],
    dedicatedSubnets: [
      { ip: '104.244.42.0', mask: 1 },
      { ip: '172.66.0.0', mask: 1 },
      { ip: '162.159.140.0', mask: 1 }
    ],
    subFeatures: [
      {
        id: 'media_video',
        label: 'حظر الفيديوهات والصور فقط (إبقاء التغريدات النصية)',
        domains: ['video.twimg.com', 'pbs.twimg.com'],
        wildcards: ['*video.twimg*', '*pbs.twimg*']
      },
      {
        id: 'spaces_live',
        label: 'حظر المساحات الصوتية والبثوث (Spaces)',
        domains: ['periscope.tv', 'pscp.tv'],
        wildcards: ['*periscope*', '*pscp.tv*']
      }
    ]
  },
  {
    id: 'facebook',
    name: 'Facebook & Messenger — فيسبوك',
    category: 'social',
    icon: 'users',
    wildcards: ['*facebook*', '*fbcdn*', '*messenger.com*', '*fbsbx*'],
    runDomains: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com', 'messenger.com', 'graph.facebook.com'],
    downloadDomains: ['fbcdn.net', 'fbsbx.com', 'fb.watch'],
    dedicatedSubnets: [
      { ip: '157.240.0.0', mask: 2 },
      { ip: '31.13.0.0', mask: 2 },
      { ip: '57.144.0.0', mask: 2 }
    ],
    subFeatures: [
      {
        id: 'watch_live',
        label: 'حظر فيديوهات وبثوث فيسبوك (Watch & Live)',
        domains: ['fb.watch', 'video.xx.fbcdn.net'],
        wildcards: ['*video*fbcdn*']
      }
    ]
  },
  {
    id: 'discord',
    name: 'Discord — ديسكورد',
    category: 'social',
    icon: 'headphones',
    wildcards: ['*discord*'],
    runDomains: ['discord.com', 'discordapp.com', 'gateway.discord.gg', 'status.discord.com', 'discord.gg', 'discord.media'],
    downloadDomains: ['cdn.discordapp.com', 'media.discordapp.net', 'dl.discordapp.net'],
    dedicatedSubnets: [
      { ip: '162.159.128.0', mask: 1 }, { ip: '162.159.130.0', mask: 1 },
      { ip: '162.159.134.0', mask: 1 }, { ip: '162.159.135.0', mask: 1 },
      { ip: '162.159.136.0', mask: 1 }, { ip: '162.159.137.0', mask: 1 }
    ],
    subFeatures: [
      {
        id: 'voice_stream',
        label: 'حظر الغرف الصوتية وبث الشاشة فقط (إبقاء المحادثة)',
        domains: ['discord.media'],
        wildcards: ['*discord.media*']
      },
      {
        id: 'attachments',
        label: 'حظر الصور والملفات المرفقة فقط',
        domains: ['cdn.discordapp.com', 'media.discordapp.net']
      }
    ]
  },
  {
    id: 'kick',
    name: 'Kick — منصة البث كيك',
    category: 'video',
    icon: 'radio',
    wildcards: ['*kick.com*', '*kickcdn*'],
    runDomains: ['kick.com', 'www.kick.com', 'ws-us2.pusher.com'],
    downloadDomains: ['kickcdn.com', 'stream.kick.com']
  },
  {
    id: 'twitch',
    name: 'Twitch — تويتش',
    category: 'video',
    icon: 'radio',
    wildcards: ['*twitch*', '*ttvnw*', '*jtvnw*'],
    runDomains: ['twitch.tv', 'www.twitch.tv', 'gql.twitch.tv', 'jtvnw.net'],
    downloadDomains: ['ttvnw.net', 'usher.ttvnw.net', 'twitchcdn.net'],
    dedicatedSubnets: [{ ip: '52.223.192.0', mask: 2 }, { ip: '99.181.64.0', mask: 2 }],
    subFeatures: [
      {
        id: 'chat',
        label: 'حظر محادثة البث المباشر فقط',
        domains: ['irc-ws.chat.twitch.tv', 'pubsub-edge.twitch.tv']
      }
    ]
  },
  {
    id: 'netflix',
    name: 'Netflix — نتفليكس',
    category: 'video',
    icon: 'tv',
    wildcards: ['*netflix*', '*nflxvideo*', '*nflxso*', '*nflximg*'],
    runDomains: ['netflix.com', 'www.netflix.com', 'api-global.netflix.com', 'nflxext.com', 'nflximg.net'],
    downloadDomains: ['nflxvideo.net', 'nflxso.net', 'fast.com'],
    dedicatedSubnets: [{ ip: '45.57.0.0', mask: 2 }]
  },
  {
    id: 'shahid',
    name: 'Shahid — شاهد',
    category: 'video',
    icon: 'film',
    wildcards: ['*shahid*'],
    runDomains: ['shahid.mbc.net', 'api2.shahid.net', 'shahid.net'],
    downloadDomains: ['shahidstatic.net']
  },
  {
    id: 'roblox',
    name: 'Roblox — روبلوكس',
    category: 'gaming',
    icon: 'gamepad',
    wildcards: ['*roblox*', '*rbxcdn*', '*rbx.com*'],
    runDomains: ['roblox.com', 'www.roblox.com', 'apis.roblox.com', 'users.roblox.com', 'robloxlabs.com'],
    downloadDomains: ['rbxcdn.com', 'setup.rbxcdn.com', 'tr.rbxcdn.com'],
    dedicatedSubnets: [{ ip: '128.116.0.0', mask: 2 }],
    subFeatures: [
      {
        id: 'voice',
        label: 'حظر المحادثة الصوتية داخل روبلوكس فقط',
        domains: ['voice.roblox.com'],
        wildcards: ['*voice.roblox*']
      }
    ]
  },
  {
    id: 'pubg',
    name: 'PUBG Mobile — ببجي موبايل',
    category: 'gaming',
    icon: 'gamepad',
    wildcards: ['*pubgmobile*', '*igamecj*', '*proximabeta*'],
    runDomains: ['pubgmobile.com', 'igamecj.com', 'proximabeta.com', 'gcloudsdk.com'],
    downloadDomains: ['dl.listdl.com', 'cdn.pubgmobile.com']
  },
  {
    id: 'valorant',
    name: 'Valorant & LoL — ألعاب رايوت',
    category: 'gaming',
    icon: 'gamepad',
    wildcards: ['*riotgames*', '*playvalorant*', '*riotcdn*', '*pvp.net*'],
    runDomains: ['playvalorant.com', 'riotgames.com', 'auth.riotgames.com', 'pvp.net', 'leagueoflegends.com'],
    downloadDomains: ['riotcdn.net', 'valorant.secure.dyn.riotcdn.net']
  },
  {
    id: 'cod',
    name: 'Call of Duty — كول أوف ديوتي',
    category: 'gaming',
    icon: 'gamepad',
    wildcards: ['*callofduty*', '*demonware*'],
    runDomains: ['callofduty.com', 'demonware.net', 'activision.com'],
    downloadDomains: ['blzddist1-a.akamaihd.net', 'battle.net']
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT & OpenAI — شات جي بي تي',
    category: 'social',
    icon: 'cpu',
    wildcards: ['*chatgpt*', '*openai*', '*oaistatic*'],
    runDomains: ['chatgpt.com', 'chat.openai.com', 'openai.com', 'api.openai.com'],
    downloadDomains: ['oaistatic.com', 'oaiusercontent.com']
  },
  {
    id: 'steam',
    name: 'Steam — ستيم',
    category: 'updates',
    icon: 'gamepad',
    wildcards: ['*steampowered*', '*steamcommunity*', '*steamcontent*', '*steamstatic*'],
    runDomains: ['steampowered.com', 'store.steampowered.com', 'steamcommunity.com', 'steamgames.com'],
    downloadDomains: ['steamcontent.com', 'steamstatic.com', 'akamai.steamstatic.com', 'cloudflare.steamstatic.com']
  },
  {
    id: 'psn',
    name: 'PlayStation Network — بلايستيشن',
    category: 'updates',
    icon: 'gamepad',
    wildcards: ['*playstation*'],
    runDomains: ['playstation.com', 'playstation.net', 'sonyentertainmentnetwork.com'],
    downloadDomains: ['gs2.ww.prod.dl.playstation.net', 'zeus.dl.playstation.net', 'ares.dl.playstation.net']
  },
  {
    id: 'epic',
    name: 'Epic Games & Fortnite — إيبيك',
    category: 'updates',
    icon: 'zap',
    wildcards: ['*epicgames*', '*fortnite*'],
    runDomains: ['epicgames.com', 'fortnite.com', 'unrealengine.com', 'ol.epicgames.com'],
    downloadDomains: ['download.epicgames.com', 'fastly-download.epicgames.com', 'epicgames-download1.akamaized.net']
  },
  {
    id: 'winupdate',
    name: 'Windows & Xbox Updates — تحديثات النظام',
    category: 'updates',
    icon: 'download',
    runDomains: ['xboxlive.com', 'xbox.com'],
    downloadDomains: ['windowsupdate.com', 'update.microsoft.com', 'delivery.mp.microsoft.com', 'dl.delivery.mp.microsoft.com', 'tlu.dl.delivery.mp.microsoft.com', 'assets1.xboxlive.com', 'assets2.xboxlive.com']
  },
  {
    id: 'appleupdates',
    name: 'Apple iOS & App Store — تحديثات آبل',
    category: 'updates',
    icon: 'download',
    runDomains: ['apps.apple.com', 'itunes.apple.com'],
    downloadDomains: ['mesu.apple.com', 'appldnld.apple.com', 'updates-http.cdn-apple.com', 'updates.cdn-apple.com', 'mzstatic.com']
  },
  {
    id: 'googleplay',
    name: 'Google Play — تحديثات أندرويد',
    category: 'updates',
    icon: 'download',
    runDomains: ['play.google.com'],
    downloadDomains: ['play-fe.googleapis.com', 'gvt1.com', 'gvt2.com', 'android.clients.google.com']
  }
];

const DEFAULT_CONFIG = {
  router: {
    host: 'http://192.168.8.1',
    username: 'admin',
    password: ''
  },
  secondaryRouter: {
    enabled: false,
    mode: 'bridge',
    host: 'http://192.168.8.2',
    username: 'admin',
    password: ''
  },
  watchdog: {
    enabled: true,
    preferredNetworkMode: '00',
    preferredLteBand: '1',
    checkIntervalSec: 30,
    rescueCount: 0,
    lastRescueAt: null,
    history: []
  },
  dnsGuard: {
    enabled: true,
    port: 53,
    upstreamPrimary: '84.235.6.55',
    upstreamSecondary: '84.235.57.230',
    familySafeMode: false,
    forceSafeSearch: false,
    youtubeRestricted: false,
    ipv6Shield: true,
    quicBlock: true,
    apnIpv4Lock: true,
    restoreDnsOnExit: true,
    syncRouterUrlFilter: true,
    syncLocalHosts: true,
    blockDohBypass: true,
    autoRouterDhcp: true
  },
  domainRules: [],
  networkAppStates: {},
  customNetworkApps: [],
  pcAppRules: [],
  deviceMeta: {
    'D8:5E:D3:79:25:22': { nickname: 'جهازي الرئيسي (PC)', icon: 'desktop', trusted: true, blocked: false }
  },
  knownMacs: ['D8:5E:D3:79:25:22'],
  activeScene: 'normal',
  networkFreeze: {
    active: false,
    frozenMacs: [],
    activatedAt: null
  },
  security: {
    pin: '',
    lockEnabled: false,
    passwordSalt: '',
    passwordHash: ''
  },
  focusTimer: {
    active: false,
    endsAt: null,
    scene: 'focus',
    label: ''
  },
  adBlock: {
    enabled: false,
    aggressiveness: 'balanced',
    responseMode: 'zero_ip',
    upstreamProfile: 'isp_fast',
    mode: 'all',
    devices: [],
    allowUserOverride: true,
    categories: {
      ads_core: true,
      mobile_game_ads: true,
      trackers_telemetry: true,
      smart_tv_ads: true,
      malware_phishing: true,
      annoyances_social: true
    },
    enabledLists: ['adaway', 'peterlowe', 'urlhaus'],
    customLists: [],
    whitelist: [],
    customBlacklist: [],
    lastUpdatedAt: null
  },
  memberPortal: {
    enabled: true,
    allowSelfAdBlock: true,
    allowSelfAppBlock: true,
    allowCustomName: true
  },
  memberProfiles: {},
  autoGameBoost: {
    enabled: true,
    autoSyncDmz: true,
    autoHealNic: true,
    pauseStoreUpdates: false,
    customExes: []
  },
  routerSnapshots: [],
  sceneSchedules: [],
  ui: {
    theme: 'dark',
    cityOverride: ''
  }
};

function sanitizeLegacyIcon(val) {
  const valid = new Set(['desktop', 'laptop', 'smartphone', 'tablet', 'tv', 'gamepad', 'router', 'cpu', 'music', 'play', 'camera', 'message', 'hash', 'headphones', 'phone', 'send', 'film', 'radio', 'zap', 'download', 'globe', 'layers', 'users', 'lock', 'shield']);
  return valid.has(val) ? val : null;
}

class Store {
  constructor() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    this.data = this._load();
    let changed = false;
    if (!this.data.security) {
      this.data.security = { ...DEFAULT_CONFIG.security };
      changed = true;
    }
    if (!this.data.security.pin) {
      this.data.security.pin = String(crypto.randomInt(100000, 1000000));
      changed = true;
    }
    if (this.data.security.lockEnabled === undefined) {
      this.data.security.lockEnabled = false;
      this.data.security.passwordSalt = this.data.security.passwordSalt || '';
      this.data.security.passwordHash = this.data.security.passwordHash || '';
      changed = true;
    }
    if (!this.data.networkFreeze) {
      this.data.networkFreeze = { active: false, frozenMacs: [], activatedAt: null };
      changed = true;
    }
    for (const mac of Object.keys(this.data.deviceMeta || {})) {
      const cur = this.data.deviceMeta[mac]?.icon;
      if (cur && !sanitizeLegacyIcon(cur)) {
        this.data.deviceMeta[mac].icon = 'desktop';
        changed = true;
      }
    }
    for (const app of this.data.customNetworkApps || []) {
      if (!sanitizeLegacyIcon(app.icon)) {
        app.icon = 'layers';
        changed = true;
      }
    }
    if (!['dark', 'light'].includes(this.data.ui?.theme)) {
      this.data.ui.theme = 'dark';
      changed = true;
    }
    if (this.data.dnsGuard?.upstreamPrimary === '1.1.1.1' || this.data.dnsGuard?.upstreamSecondary === '9.9.9.9') {
      this.data.dnsGuard.upstreamPrimary = '84.235.6.55';
      this.data.dnsGuard.upstreamSecondary = '84.235.57.230';
      changed = true;
    }
    if (this.data.dnsGuard.ipv6Shield === undefined) {
      this.data.dnsGuard.ipv6Shield = true;
      this.data.dnsGuard.quicBlock = true;
      changed = true;
    }
    if (this.data.dnsGuard.restoreDnsOnExit === undefined) {
      this.data.dnsGuard.restoreDnsOnExit = true;
      this.data.dnsGuard.apnIpv4Lock = true;
      changed = true;
    }
    if (!this.data.secondaryRouter) {
      this.data.secondaryRouter = { ...DEFAULT_CONFIG.secondaryRouter };
      changed = true;
    }
    if (!this.data.adBlock) {
      this.data.adBlock = JSON.parse(JSON.stringify(DEFAULT_CONFIG.adBlock));
      changed = true;
    }
    if (!this.data.memberPortal) {
      this.data.memberPortal = { ...DEFAULT_CONFIG.memberPortal };
      changed = true;
    }
    if (!this.data.memberProfiles || typeof this.data.memberProfiles !== 'object') {
      this.data.memberProfiles = {};
      changed = true;
    }
    if (!this.data.autoGameBoost) {
      this.data.autoGameBoost = { ...DEFAULT_CONFIG.autoGameBoost };
      changed = true;
    }
    if (!Array.isArray(this.data.routerSnapshots)) {
      this.data.routerSnapshots = [];
      changed = true;
    }
    if (!Array.isArray(this.data.sceneSchedules)) {
      this.data.sceneSchedules = [];
      changed = true;
    }
    if (changed) this.save();
  }

  _load() {
    try {
      if (fs.existsSync(CONFIG_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
        return {
          ...DEFAULT_CONFIG,
          ...parsed,
          router: { ...DEFAULT_CONFIG.router, ...(parsed.router || {}) },
          watchdog: { ...DEFAULT_CONFIG.watchdog, ...(parsed.watchdog || {}) },
          dnsGuard: { ...DEFAULT_CONFIG.dnsGuard, ...(parsed.dnsGuard || {}) },
          security: { ...DEFAULT_CONFIG.security, ...(parsed.security || {}) },
          networkFreeze: { ...DEFAULT_CONFIG.networkFreeze, ...(parsed.networkFreeze || {}) },
          adBlock: {
            ...DEFAULT_CONFIG.adBlock,
            ...(parsed.adBlock || {}),
            categories: { ...DEFAULT_CONFIG.adBlock.categories, ...((parsed.adBlock && parsed.adBlock.categories) || {}) }
          },
          memberPortal: { ...DEFAULT_CONFIG.memberPortal, ...(parsed.memberPortal || {}) },
          memberProfiles: parsed.memberProfiles && typeof parsed.memberProfiles === 'object' ? parsed.memberProfiles : {},
          ui: { ...DEFAULT_CONFIG.ui, ...(parsed.ui || {}) }
        };
      }
    } catch (err) {
      console.error('[Store] Failed loading config, using defaults:', err.message);
    }
    const fresh = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    this._write(fresh);
    return fresh;
  }

  _write(obj = this.data) {
    try {
      const tmp = CONFIG_PATH + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
      fs.renameSync(tmp, CONFIG_PATH);
    } catch (err) {
      console.error('[Store] Failed writing config:', err.message);
    }
  }

  save() {
    this._write(this.data);
  }

  setAppPassword(plainPassword, enableLock = true) {
    const pwd = String(plainPassword || '').trim();
    if (!enableLock && !pwd) {
      this.data.security.lockEnabled = false;
      this.save();
      return;
    }
    if (pwd.length < 4) {
      throw new Error('يجب أن تتكون كلمة المرور أو الرمز من 4 خانات على الأقل');
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(pwd, salt, 60000, 32, 'sha256').toString('hex');
    this.data.security.passwordSalt = salt;
    this.data.security.passwordHash = hash;
    this.data.security.lockEnabled = !!enableLock;
    this.save();
  }

  verifyAppPassword(plainPassword) {
    const sec = this.data.security || {};
    if (!sec.passwordHash || !sec.passwordSalt) return false;
    const candidate = crypto.pbkdf2Sync(String(plainPassword || '').trim(), sec.passwordSalt, 60000, 32, 'sha256').toString('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(sec.passwordHash, 'hex'));
    } catch {
      return false;
    }
  }

  getAllNetworkAppDefs() {
    const custom = Array.isArray(this.data.customNetworkApps) ? this.data.customNetworkApps : [];
    return [...custom.map((c) => ({ ...c, icon: sanitizeLegacyIcon(c.icon) || 'layers', isCustom: true })), ...BUILTIN_NETWORK_APPS];
  }

  getNetworkAppsWithState() {
    return this.getAllNetworkAppDefs().map((app) => {
      const st = this.data.networkAppStates[app.id] || {
        blockRun: false,
        blockDownload: false,
        blockedFeatures: [],
        mode: 'all',
        devices: [],
        hits: 0
      };
      return {
        ...app,
        ...st,
        blockedFeatures: Array.isArray(st.blockedFeatures) ? st.blockedFeatures : []
      };
    });
  }

  getMemberProfile(clientIp, deviceObj = null, userAgent = '') {
    const cleanIp = String(clientIp || '').replace(/^::ffff:/, '').trim();
    if (!cleanIp) return null;
    if (!this.data.memberProfiles) this.data.memberProfiles = {};

    const mac = (deviceObj?.mac || '').toUpperCase();
    let prof = this.data.memberProfiles[cleanIp];

    // Migrate profile seamlessly if the same phone MAC got a new DHCP IP
    if (!prof && mac) {
      const prevKey = Object.keys(this.data.memberProfiles).find((k) => this.data.memberProfiles[k]?.mac === mac);
      if (prevKey) {
        prof = this.data.memberProfiles[prevKey];
        delete this.data.memberProfiles[prevKey];
        prof.ip = cleanIp;
        this.data.memberProfiles[cleanIp] = prof;
      }
    }

    const guessedUaName = (() => {
      const ua = String(userAgent || '');
      if (/iPhone/i.test(ua)) return 'هاتف iPhone';
      if (/iPad/i.test(ua)) return 'جهاز iPad';
      const andMatch = ua.match(/Android\s+[\d.]+;\s*([^;)]+)/i);
      if (andMatch && andMatch[1]) {
        const model = andMatch[1].replace(/Build\/.*$/i, '').trim();
        if (model && model !== 'K') return `هاتف ${model}`;
        return 'هاتف Android';
      }
      if (/Macintosh/i.test(ua)) return 'جهاز Mac';
      if (/Windows/i.test(ua)) return 'جهاز Windows';
      return '';
    })();

    const detectedName =
      (deviceObj?.hostname && deviceObj.hostname !== 'جهاز متصل' ? deviceObj.hostname : '') ||
      deviceObj?.nickname ||
      guessedUaName ||
      `جهاز (${cleanIp})`;

    if (!prof) {
      prof = {
        ip: cleanIp,
        mac: mac || '',
        detectedName,
        customName: deviceObj?.nickname || '',
        icon: sanitizeLegacyIcon(deviceObj?.icon) || (/iPad/i.test(userAgent) ? 'tablet' : /Windows|Mac/i.test(userAgent) ? 'laptop' : 'smartphone'),
        bio: '',
        notes: [],
        adBlock: {
          mode: 'auto', // 'auto' | 'on' | 'off'
          aggressiveness: 'balanced',
          categories: {
            ads_core: true,
            mobile_game_ads: true,
            trackers_telemetry: true,
            smart_tv_ads: true,
            malware_phishing: true,
            annoyances_social: true
          },
          whitelist: []
        },
        selfBlock: {
          safeSearch: false,
          youtubeRestricted: false,
          apps: [],
          subFeatures: {},
          domains: [],
          timerEndsAt: null,
          timerLabel: ''
        },
        stats: {
          adsBlocked: 0,
          rulesBlocked: 0,
          totalQueries: 0,
          recentEvents: []
        },
        createdAt: Date.now(),
        lastSeenAt: Date.now()
      };
      this.data.memberProfiles[cleanIp] = prof;
      this.save();
    } else {
      let dirty = false;
      if (mac && prof.mac !== mac) { prof.mac = mac; dirty = true; }
      if (detectedName && (!prof.detectedName || prof.detectedName.startsWith('جهاز ('))) {
        prof.detectedName = detectedName;
        dirty = true;
      }
      prof.lastSeenAt = Date.now();
      if (dirty) this.save();
    }
    return prof;
  }

  exportBackup() {
    return {
      exportedAt: new Date().toISOString(),
      version: '5.5.0',
      domainRules: this.data.domainRules,
      networkAppStates: this.data.networkAppStates,
      customNetworkApps: this.data.customNetworkApps || [],
      pcAppRules: this.data.pcAppRules,
      deviceMeta: this.data.deviceMeta,
      adBlock: this.data.adBlock,
      memberPortal: this.data.memberPortal,
      memberProfiles: this.data.memberProfiles,
      watchdog: this.data.watchdog,
      dnsGuard: this.data.dnsGuard,
      ui: this.data.ui
    };
  }

  importBackup(payload) {
    if (!payload || typeof payload !== 'object') throw new Error('ملف النسخة الاحتياطية غير صالح');
    if (Array.isArray(payload.domainRules)) this.data.domainRules = payload.domainRules;
    if (payload.networkAppStates && typeof payload.networkAppStates === 'object') this.data.networkAppStates = payload.networkAppStates;
    if (Array.isArray(payload.customNetworkApps)) this.data.customNetworkApps = payload.customNetworkApps;
    if (Array.isArray(payload.pcAppRules)) this.data.pcAppRules = payload.pcAppRules;
    if (payload.deviceMeta && typeof payload.deviceMeta === 'object') this.data.deviceMeta = payload.deviceMeta;
    if (payload.adBlock && typeof payload.adBlock === 'object') this.data.adBlock = { ...this.data.adBlock, ...payload.adBlock };
    if (payload.memberPortal && typeof payload.memberPortal === 'object') this.data.memberPortal = { ...this.data.memberPortal, ...payload.memberPortal };
    if (payload.memberProfiles && typeof payload.memberProfiles === 'object') this.data.memberProfiles = payload.memberProfiles;
    if (payload.watchdog && typeof payload.watchdog === 'object') this.data.watchdog = { ...this.data.watchdog, ...payload.watchdog };
    if (payload.dnsGuard && typeof payload.dnsGuard === 'object') this.data.dnsGuard = { ...this.data.dnsGuard, ...payload.dnsGuard };
    if (payload.ui && typeof payload.ui === 'object') this.data.ui = { ...this.data.ui, ...payload.ui };
    this.save();
  }
}

module.exports = {
  store: new Store(),
  BUILTIN_NETWORK_APPS,
  DATA_DIR
};
