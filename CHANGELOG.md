# Changelog

All notable changes to DumbDiagrams are documented here. The project follows
the versioning policy in [docs/RELEASE.md](./docs/RELEASE.md).

## [Unreleased]

## [0.5.3] - 2026-12-18

### Added

- **catalog:** add vendor-neutral resources provider ([64e5085](https://github.com/dumbdiagrams/dumb-diagrams/commit/64e5085e45c6b262f6688945766764c620cf40fe))

### Fixed

- **catalog:** keep resources tab out of boundaries and sync CLI notices ([e81b2aa](https://github.com/dumbdiagrams/dumb-diagrams/commit/e81b2aa2acbb687c62c3cdfddb67d9357dc444b2))

## [0.5.2] - 2026-12-14

### Added

- **editor:** add draft-and-save flow for hosted studio settings ([850c5b1](https://github.com/dumbdiagrams/dumb-diagrams/commit/850c5b1b849292533b7418beceb7eda00940184c))
- add support for mixing cloud providers in diagrams ([cd28272](https://github.com/dumbdiagrams/dumb-diagrams/commit/cd28272edbe41220ecf80f71d25265cb1dafce27))

### Fixed

- **editor:** respect editor validation options in clipboard operations ([d973178](https://github.com/dumbdiagrams/dumb-diagrams/commit/d973178560f4a4084aae695a5cd9b50b5db50256))

## [0.5.1] - 2026-12-09

### Added

- **editor:** implement resource type swapping and enhance alignment guides ([e935855](https://github.com/dumbdiagrams/dumb-diagrams/commit/e9358550f67d74d353a31f6451690442d6f847e7))

### Fixed

- **editor:** adjust distribution logic to allow for 2 selected items ([1a271db](https://github.com/dumbdiagrams/dumb-diagrams/commit/1a271db23f1a95f4a36c4bb87f226bdd363f11c7))

## [0.5.0] - 2026-12-09

### Added

- **editor:** enhance object alignment and canvas interaction features ([8167141](https://github.com/dumbdiagrams/dumb-diagrams/commit/816714189426d655eafac2864a008f9c4925a523))
- **editor:** optimize canvas interactions and improve marquee functionality ([44497b9](https://github.com/dumbdiagrams/dumb-diagrams/commit/44497b90647005d023223adbfce27b1dc99fbc6b))
- **editor:** improve asset grid virtualization and scrolling behavior ([86cc499](https://github.com/dumbdiagrams/dumb-diagrams/commit/86cc4996a4239197343ad75ff3e24cc4040b6300))
- **blog:** add syndication links to blog article and update styles ([d292416](https://github.com/dumbdiagrams/dumb-diagrams/commit/d292416889045e111223cb43456514da3b2f53a8))
- **editor:** enhance alignment and distribution features in the canvas ([f239747](https://github.com/dumbdiagrams/dumb-diagrams/commit/f2397476ecdd287f9d7c4c26fe16e8879d970567))
- **editor:** add documentation link to help menu and update tests ([4037258](https://github.com/dumbdiagrams/dumb-diagrams/commit/4037258d665b67229f2a3042f7df274b3ed879d5))
- **website:** enhance contact page with email copy functionality ([30ff6c5](https://github.com/dumbdiagrams/dumb-diagrams/commit/30ff6c5209787ecaf37c166d6004c0860836382a))
- **website:** add contact page and improve privacy configuration ([9d7cd8f](https://github.com/dumbdiagrams/dumb-diagrams/commit/9d7cd8f8251e152397637e7173309c974696f975))

### Changed

- **e2e:** improve object bounding box retrieval with polling mechanism ([ef3d491](https://github.com/dumbdiagrams/dumb-diagrams/commit/ef3d49192d14c9c6f1a590b724902716638b9bb7))
- **website:** reorganize documentation structure and update tests ([8e56595](https://github.com/dumbdiagrams/dumb-diagrams/commit/8e565955e35f949eb21b58d912417a591b374569))

### Fixed

- **asset-budget:** update CSS byte limit for editor asset budget ([92fe951](https://github.com/dumbdiagrams/dumb-diagrams/commit/92fe951dbac3a8086030c04b6bee09dc9d0f5d57))
- **docs:** clarify snap to grid functionality in studio documentation ([d390da0](https://github.com/dumbdiagrams/dumb-diagrams/commit/d390da07399cef558e40d32caa05feaaf730f02b))
- **e2e:** ensure studio is ready before importing files in tab limit test ([713a707](https://github.com/dumbdiagrams/dumb-diagrams/commit/713a7075a83371f610ff74e6380d225e2a7b7150))

## [0.4.1] - 2026-12-09

### Added

- **editor:** enhance support menu with heart icon and improve tab overflow handling ([5bacc82](https://github.com/dumbdiagrams/dumb-diagrams/commit/5bacc82049397a617c1b353ba963aa301acab720))

### Fixed

- **e2e:** update autosave test to handle multiple tabs correctly ([9501e06](https://github.com/dumbdiagrams/dumb-diagrams/commit/9501e06ac2df584fbfa6a687c23fd1d9ea671a65))

## [0.4.0] - 2026-12-08

### Added

- **website:** update HTML budget for homepage performance ([fc99ad4](https://github.com/dumbdiagrams/dumb-diagrams/commit/fc99ad4a586e3005fcc7dd7fec13c923bc3c019b))
- **website:** improve mobile navigation and interaction handling ([c96c765](https://github.com/dumbdiagrams/dumb-diagrams/commit/c96c7659215bd14fe9fe8ca49cf0fa74dd091fa3))
- **website:** optimize touch interactions and mobile navigation loading ([7ff6f50](https://github.com/dumbdiagrams/dumb-diagrams/commit/7ff6f5088e32e183e11379234c26ff2dc8d4c844))
- **website:** enhance mobile layout for examples section ([e8c6428](https://github.com/dumbdiagrams/dumb-diagrams/commit/e8c642821256052c0d74f5a4b601727dd33d8158))
- **website:** enhance footer and mobile navigation interactions ([19fa94a](https://github.com/dumbdiagrams/dumb-diagrams/commit/19fa94afcf29fd3ee49d00aae3f182b3a7d6326f))
- **editor:** add mobile note and enhance touch interactions ([9798b7c](https://github.com/dumbdiagrams/dumb-diagrams/commit/9798b7c788ff5a6d2a3166913b03878ab298a679))
- **website:** enhance example navigation and improve performance ([4d28645](https://github.com/dumbdiagrams/dumb-diagrams/commit/4d286456a320ac42ef11c6d110926dc961dac8f6))
- **studio:** implement mobile layout and touch interactions for Studio ([2be6d0e](https://github.com/dumbdiagrams/dumb-diagrams/commit/2be6d0eb5d31dc54bbcdbd94cca97e071c868cde))
- **studio:** add new tests for clipboard functionality and command palette interactions ([ca72458](https://github.com/dumbdiagrams/dumb-diagrams/commit/ca724584e8d2f7e2ffff8341dc97e6e975594ed0))
- **studio:** add theme, export and shortcuts commands with Ctrl keys to the palette ([94a6c73](https://github.com/dumbdiagrams/dumb-diagrams/commit/94a6c73f4f98b7fbc635e4d250b408d6b7e89cc3))
- **studio:** offer Undo after deleting and show messages above dialogs ([09a26e4](https://github.com/dumbdiagrams/dumb-diagrams/commit/09a26e482571ca139aae8cc55e532589fa03f036))
- **studio:** edit a resource's main label on the canvas by double-clicking ([98280a2](https://github.com/dumbdiagrams/dumb-diagrams/commit/98280a2696756cac60ee225911c625f95f872b03))
- **studio:** add catalog items by dragging them onto the canvas ([689d51b](https://github.com/dumbdiagrams/dumb-diagrams/commit/689d51b42acc27c50d72feefe35967afe8d2f1d2))
- **studio:** ask before replacing a workspace saved by another tab ([b724521](https://github.com/dumbdiagrams/dumb-diagrams/commit/b724521005cb8ea8bb52bf16028afa2042cc7857))
- **studio:** add bulk selection editing and grid alignment ([820b639](https://github.com/dumbdiagrams/dumb-diagrams/commit/820b639a53f3611d3d946fcf7c5aab764cc979ae))
- **studio:** add a reusable custom icon library ([7a5fe45](https://github.com/dumbdiagrams/dumb-diagrams/commit/7a5fe455f3640a522b10d06347451945a900b2a6))
- **project:** add Ko-fi support links and a Studio support dialog ([b323c4b](https://github.com/dumbdiagrams/dumb-diagrams/commit/b323c4b0697427ab823d21693ecb2c55904cd930))
- **studio:** add text previews and reusable dropdowns ([3fec5c8](https://github.com/dumbdiagrams/dumb-diagrams/commit/3fec5c86b0a48e59f25620b8a548b9fcaba048da))
- **catalog:** rank results and recognize service abbreviations ([0197b7a](https://github.com/dumbdiagrams/dumb-diagrams/commit/0197b7a960a28ffbca576999f55a19b7d74383f3))
- **catalog:** add SAP Business Technology Platform support ([2b1c831](https://github.com/dumbdiagrams/dumb-diagrams/commit/2b1c831dd930699722e2148e4afc31091378a986))
- **studio:** highlight .dgm syntax in the source drawer ([1add217](https://github.com/dumbdiagrams/dumb-diagrams/commit/1add217df90a7bb7eb8d2d28c8a3549e48ff004d))
- **website:** enhance analytics integration with Cloudflare support ([f1e277a](https://github.com/dumbdiagrams/dumb-diagrams/commit/f1e277a53c72c6eea407788bba4d9817da5ee643))
- **website:** redesign the 404 page with the animated logo ([0eb7adf](https://github.com/dumbdiagrams/dumb-diagrams/commit/0eb7adf38ae24a352c845658e33d066c749c3e2f))
- **website:** add a full-screen phone menu ([5cadc5c](https://github.com/dumbdiagrams/dumb-diagrams/commit/5cadc5cf689a17f1f8a0a42fd571b31a9113b8ca))
- **website:** make the hero Studio preview clickable ([beb9689](https://github.com/dumbdiagrams/dumb-diagrams/commit/beb9689a9cf83239cf957eb117c85676c424fd0c))
- **studio:** drag nested boundaries together ([9f1161d](https://github.com/dumbdiagrams/dumb-diagrams/commit/9f1161d27c590711f51e7d179533093a5ccd4a01))
- **studio:** group into existing boundaries instead of wrapping them ([b0890c5](https://github.com/dumbdiagrams/dumb-diagrams/commit/b0890c5e5e6806bd38abfb2a08bffef18abb6dd5))
- **studio:** ungroup several boundaries one level at a time ([18db38b](https://github.com/dumbdiagrams/dumb-diagrams/commit/18db38b75be1461987d5ff87433b5f6ddae38305))
- **studio:** add a boundary style that draws no line or fill ([7838eab](https://github.com/dumbdiagrams/dumb-diagrams/commit/7838eab51a089adba9c31030b1ef988e65468eea))
- **studio:** create groups without a default label ([f0d68dd](https://github.com/dumbdiagrams/dumb-diagrams/commit/f0d68dd54b815da165defd1a8fa509d1eb759907))
- **website:** count Open Studio clicks after analytics consent ([80d849c](https://github.com/dumbdiagrams/dumb-diagrams/commit/80d849c84d7034cdc069a90d05713bc5a50e1b20))
- **website:** play a routing example in the engine section ([aaf6896](https://github.com/dumbdiagrams/dumb-diagrams/commit/aaf6896a202f7e8edb5f50ba3bac1e51a67afd98))
- **website:** add scroll entrances and smooth wheel scrolling ([127027d](https://github.com/dumbdiagrams/dumb-diagrams/commit/127027d4b0ee7e0c5bbef2235a3fa1b7f0ab1be4))
- **website:** show cloud provider logos in the hero ([5f6d026](https://github.com/dumbdiagrams/dumb-diagrams/commit/5f6d026460cd90406a7152e84a7a207024cb0b50))
- **website:** switch to Geist, Geist Mono and Instrument Serif ([8df612d](https://github.com/dumbdiagrams/dumb-diagrams/commit/8df612d9407b35f12b73f5b12ceaa2d1fabd6e53))
- **studio:** walk the quick tour through each drawer and the Inspector ([ff54d2f](https://github.com/dumbdiagrams/dumb-diagrams/commit/ff54d2f42af64618b42b5daae0f85ec2b4806e3d))
- **studio:** explain live sync in a hover card ([3d63597](https://github.com/dumbdiagrams/dumb-diagrams/commit/3d63597e38714f18e37d0d5fe15dd9d5e880c222))
- **studio:** explain why a selection cannot be grouped ([82c2420](https://github.com/dumbdiagrams/dumb-diagrams/commit/82c24209698646c8a2b7bb8bbb9efba4c533dfab))
- **studio:** glide wheel motion for smoother canvas panning and zoom ([c14af64](https://github.com/dumbdiagrams/dumb-diagrams/commit/c14af64fa818547e2448402e85212c3259b4fc74))
- **studio:** rename or hide a resource's main label ([0a7d3d9](https://github.com/dumbdiagrams/dumb-diagrams/commit/0a7d3d96d67f23f8dce1c0e9f66b2e8731afbb3e))
- **studio:** drawers stay open after drag-drops and close on a double click of their rail icon ([0c95b88](https://github.com/dumbdiagrams/dumb-diagrams/commit/0c95b8812e3e71ec14a4bc405340279d2d66f3bf))
- **studio:** drag note style cards from the note drawer onto the canvas ([8b907fa](https://github.com/dumbdiagrams/dumb-diagrams/commit/8b907fa545f607d24ff9998bef1752bcb896f216))
- **studio:** a dashed Boundary card in the Cloud tab of the Boundaries drawer ([5e94915](https://github.com/dumbdiagrams/dumb-diagrams/commit/5e94915df4dfd245d49f9281a9601d76b8eabc61))
- **website:** apply the identity to the privacy and 404 pages ([585c391](https://github.com/dumbdiagrams/dumb-diagrams/commit/585c39165ae7f6393e8b9ca896d5979f7dbcbc40))
- **website:** mobile header, menu and hero polish from the mobile board ([a4b7829](https://github.com/dumbdiagrams/dumb-diagrams/commit/a4b78293da77ad560fedab9f437dbe86a916da67))
- **studio:** restyle the source error banner, progress card, toast and loading state ([f662a9e](https://github.com/dumbdiagrams/dumb-diagrams/commit/f662a9ed56c76fc7d341709e0693c36227fb5e1d))
- **docs:** apply the new identity to the documentation pages ([861e035](https://github.com/dumbdiagrams/dumb-diagrams/commit/861e035dd21383e52f2419c62a9945d2d2fd6e8a))
- **website:** apply the new identity to the home page ([5b6b1aa](https://github.com/dumbdiagrams/dumb-diagrams/commit/5b6b1aadc58e4b69427f7868f5c2af41d30b8a1d))
- **studio:** status-state polish (issue pill chevron, red Waiting pill) ([5c80001](https://github.com/dumbdiagrams/dumb-diagrams/commit/5c80001a41f90fb853aa3f93991919045ccba8ee))
- **studio:** export chevron menu with extension badges ([968febe](https://github.com/dumbdiagrams/dumb-diagrams/commit/968febeae2314912a269a08726a0ff223cf86c51))
- **studio:** source drawer parity (icon toolbar, status footer, wider, no wrap) ([a106c9a](https://github.com/dumbdiagrams/dumb-diagrams/commit/a106c9a7a8f554640a0248f105a48a38a6ef010f))
- **studio:** two-column welcome dialog ([d1acd08](https://github.com/dumbdiagrams/dumb-diagrams/commit/d1acd08c470414880770111dc642fe2e18a04218))
- **studio:** export dialog with a live preview beside the options ([99bda4d](https://github.com/dumbdiagrams/dumb-diagrams/commit/99bda4deb08c49303539d0d29b5a566919b64903))
- **studio:** layers drawer as a collapsible hierarchy with a connections section ([0883302](https://github.com/dumbdiagrams/dumb-diagrams/commit/088330282d473adc294a791cbba837d634c3d7da))
- **studio:** one keycap per key, switch rows in menus, and the full command palette ([9d5b5df](https://github.com/dumbdiagrams/dumb-diagrams/commit/9d5b5df448053d6359b3c4063202c44c4387e13e))
- **docs:** apply the new identity to the documentation ([8bd9323](https://github.com/dumbdiagrams/dumb-diagrams/commit/8bd93230b68b6a7885ba3cc9cab00b514e5b6293))
- **website:** add a route-choice diagram to the engine section ([75c043e](https://github.com/dumbdiagrams/dumb-diagrams/commit/75c043eec32276f8259d888d1b3bc044b8ca7ba5))
- **website:** redraw the hero Studio mockup in the new Studio identity ([b62bc7b](https://github.com/dumbdiagrams/dumb-diagrams/commit/b62bc7ba4918a9da135ec18dac4c75230387247a))
- **website:** rebuild the hero IDE mockup with real syntax-coloured source ([8b113e9](https://github.com/dumbdiagrams/dumb-diagrams/commit/8b113e93c8153d3ce6e837257436d797d149834f))
- **website:** night-navy terminal with a Project ready card ([ab6f65e](https://github.com/dumbdiagrams/dumb-diagrams/commit/ab6f65ecad86d58d1347aba90ac2adef7f06074e))
- **website:** pill stepper with autoplay for the hero journey ([d5ae564](https://github.com/dumbdiagrams/dumb-diagrams/commit/d5ae5642163766dc9c5ea5bb67cd5a35c94ae1ab))
- **studio:** refresh welcome and turn the agent note into an instruction ([5445088](https://github.com/dumbdiagrams/dumb-diagrams/commit/54450885b3a6c3ff34500b15fb7597d8bfb08cf7))
- **studio:** refresh menus, dialogs and keyboard keys ([7e875ef](https://github.com/dumbdiagrams/dumb-diagrams/commit/7e875effad2147c1c10503716d7bc22c243e0cb1))
- **studio:** floating panels, drawers and fields ([453f4c2](https://github.com/dumbdiagrams/dumb-diagrams/commit/453f4c287f947160929969c5bdc9ed6887c40be7))
- **studio:** refresh tool rail, zoom capsule and footer ([8dd565d](https://github.com/dumbdiagrams/dumb-diagrams/commit/8dd565d6720f07f165b987a5aa7a6dbe8fe1a460))
- **studio:** refresh toolbar and file-sync pill ([84a94cf](https://github.com/dumbdiagrams/dumb-diagrams/commit/84a94cfe5a4b5bbd610f38d257f6cd085f60a62f))
- **studio:** chrome-style tab strip with joined active tab ([ccc9619](https://github.com/dumbdiagrams/dumb-diagrams/commit/ccc9619d8782f575e4e235d71c9790bc6f6e285b))
- **studio:** refresh design tokens ([61711be](https://github.com/dumbdiagrams/dumb-diagrams/commit/61711be9efba8f6d22b89e89bc598608202819a2))

### Changed

- **website:** update ledger score styles for improved layout ([f17f363](https://github.com/dumbdiagrams/dumb-diagrams/commit/f17f363f43d90e43bed2c6b0cfc8affd92c7bc04))
- **website:** update development scripts and documentation ([98311df](https://github.com/dumbdiagrams/dumb-diagrams/commit/98311dfc8bbcea5ecebb03e9b284a767f32692ee))
- **editor:** simplify workspace tab styles by removing redundant hover and focus-visible rules ([ab6fb48](https://github.com/dumbdiagrams/dumb-diagrams/commit/ab6fb4819be5f770ba3ebc3cb0a54e90f43488d3))
- **website:** update dependencies and asset paths ([20cbf24](https://github.com/dumbdiagrams/dumb-diagrams/commit/20cbf249b2310ba6426b3997c81b3312357f714a))
- **website:** update README, blog, and Studio content for clarity and consistency ([b0bc3ba](https://github.com/dumbdiagrams/dumb-diagrams/commit/b0bc3ba34e5432bdc3f2667eddf9bec2ed7df7ce))
- **website:** enhance README and site structure with new manual Studio section and blog link ([98595f8](https://github.com/dumbdiagrams/dumb-diagrams/commit/98595f80a7bf8d4f0e64147f5f074e115457cb5c))
- **studio:** use the accent colour for active controls and headings ([39588ec](https://github.com/dumbdiagrams/dumb-diagrams/commit/39588ecbd1c4cc3746bf19da759d177046b54ed2))
- **editor:** update toolbar styles for improved responsiveness and adjust file input name in tests ([62c14ae](https://github.com/dumbdiagrams/dumb-diagrams/commit/62c14aead92ce38db1f07cae396efc5f145033d3))
- **tests:** simplify button clickability checks with a reusable function ([9a170b3](https://github.com/dumbdiagrams/dumb-diagrams/commit/9a170b36b9385a8017a703577af30430a2896051))
- **deps:** upgrade to pnpm 12 and refresh workspace dependencies ([077e743](https://github.com/dumbdiagrams/dumb-diagrams/commit/077e7436b5a63bb4f934f14970c8f79972b1a0ab))
- **workflows:** tighten validation and reuse the hosted Studio build ([bcff1f9](https://github.com/dumbdiagrams/dumb-diagrams/commit/bcff1f9daab79cede44999ec341bbc393dc900e3))
- **cli:** publish a smaller npm package and link to release source ([043365b](https://github.com/dumbdiagrams/dumb-diagrams/commit/043365bd9f446c651fcb2d352e13529abb069ee7))
- **website:** reduce font preloads and logo image payload ([42d47b3](https://github.com/dumbdiagrams/dumb-diagrams/commit/42d47b37376323febddc0c0b1cebe69a957cddf4))
- **website:** run smooth scrolling frames on demand ([f24eeb4](https://github.com/dumbdiagrams/dumb-diagrams/commit/f24eeb4e32f248e2c886fa9b3b7696d0328ba628))
- **website:** trim bundled search assets and indexed content ([1e56917](https://github.com/dumbdiagrams/dumb-diagrams/commit/1e56917c57d5a980ba03d40116f0da421bb2fbfb))
- **website:** reuse published SVGs in the reviewed gallery ([a404d50](https://github.com/dumbdiagrams/dumb-diagrams/commit/a404d5066c6e63a5a953e1a9fa8d42057dd9497d))
- **tooling:** strengthen lint and TypeScript checks ([791ac53](https://github.com/dumbdiagrams/dumb-diagrams/commit/791ac53102c9af07d718a6d5a1db6e719f49d179))
- **studio:** reduce asset browser rendering work ([bf32dc3](https://github.com/dumbdiagrams/dumb-diagrams/commit/bf32dc3efa10e0156d716c1003878c2fe518714d))
- **studio:** lazy-load secondary dialogs ([f4fce86](https://github.com/dumbdiagrams/dumb-diagrams/commit/f4fce860d786cc0adf4536755d9bef59dfb45555))
- **studio:** reduce canvas and drag preview work ([5f93df4](https://github.com/dumbdiagrams/dumb-diagrams/commit/5f93df42c1ec48e828b28cae9679b7496f6459ec))
- **studio:** reuse the compile worker and skip unused SVG output ([e4a1efb](https://github.com/dumbdiagrams/dumb-diagrams/commit/e4a1efb79c8023a92933d429e28e5118d4319e39))
- **router:** reuse search buffers and cache route costs ([8f6161f](https://github.com/dumbdiagrams/dumb-diagrams/commit/8f6161f57dbb3edeb4726689b431d73bb7ac1286))
- **catalog:** streamline Studio asset staging ([2cfc586](https://github.com/dumbdiagrams/dumb-diagrams/commit/2cfc586375454ac731754e01cf7954c1d5e66ea3))
- **catalog:** compact and lazily decode the runtime manifest ([e09e1c3](https://github.com/dumbdiagrams/dumb-diagrams/commit/e09e1c3f54c3601f0da5b725c94895c4c072d04a))
- **tests:** update Playwright configurations and enhance test documentation ([b1c2c81](https://github.com/dumbdiagrams/dumb-diagrams/commit/b1c2c81a7d222db94edeb93a67c80d4c2cd7e3a1))
- update dependencies and assets ([353774e](https://github.com/dumbdiagrams/dumb-diagrams/commit/353774eea983f708f002e21381a6ed8911da2d10))
- **docs:** keep download links aligned to the right ([a98062e](https://github.com/dumbdiagrams/dumb-diagrams/commit/a98062eceef3b8abdf6aa457ed3da54d722d61c8))
- **brand:** add the logo SVG assets ([82f0e4d](https://github.com/dumbdiagrams/dumb-diagrams/commit/82f0e4d9716d133ed3ae8ff51b2af79b4dd333ee))
- **website:** simplify the provider strip ([6c3b8c6](https://github.com/dumbdiagrams/dumb-diagrams/commit/6c3b8c61696d9b9606fdd610d5e29c70ea56e6a2))
- **website:** polish tablet and phone layouts ([efd4d13](https://github.com/dumbdiagrams/dumb-diagrams/commit/efd4d130d0a43802c3e163e3d8587650075308f8))
- **website:** turn the example tabs into a progress track ([aef4f83](https://github.com/dumbdiagrams/dumb-diagrams/commit/aef4f833e914645c10d1331c6d8143decf4a6ae4))
- **website:** show hero stages as a progress track and crossfade panels ([8bdec00](https://github.com/dumbdiagrams/dumb-diagrams/commit/8bdec008bfdc805f61c2ec2693ba427db3fda20b))
- **website:** flatten buttons, cards and section accents ([657b28a](https://github.com/dumbdiagrams/dumb-diagrams/commit/657b28addf544905156ad9d78e49160e771b1928))
- **website:** redesign the analytics consent banner ([d06b930](https://github.com/dumbdiagrams/dumb-diagrams/commit/d06b93058bcd485255b9bfd537f184a675147b1e))
- **docs:** restyle documentation figures and examples ([2810ca1](https://github.com/dumbdiagrams/dumb-diagrams/commit/2810ca19ed253a7c6364037d939851931c8200df))
- **website:** tune short-screen, tablet and phone layouts and canvas grids ([601e92f](https://github.com/dumbdiagrams/dumb-diagrams/commit/601e92f5bed9a783bf3fc108d1ee48c3d7305a3a))
- **website:** unify hover and focus states for clickable elements ([0fdea5a](https://github.com/dumbdiagrams/dumb-diagrams/commit/0fdea5a5e37f9ca649ede1367ddc9adcf9210ad7))
- **studio:** write the product name as Dumb Diagrams ([38d5b2e](https://github.com/dumbdiagrams/dumb-diagrams/commit/38d5b2e07c9a0385803e751de4c313a1c48b1230))
- **studio:** use the brand code font for all code ([a521c89](https://github.com/dumbdiagrams/dumb-diagrams/commit/a521c892cffe62c536b566c6f6fd7718281c43bf))
- **studio:** add context menu icons and keep the menu on screen ([34533a9](https://github.com/dumbdiagrams/dumb-diagrams/commit/34533a98e645e01f4433cca11ca9545ef661d278))
- **studio:** redesign the Text note preview ([9455100](https://github.com/dumbdiagrams/dumb-diagrams/commit/9455100854b986024093b5c552af167a1c79fee0))
- **studio:** restore the line grid on the canvas ([f4f39b4](https://github.com/dumbdiagrams/dumb-diagrams/commit/f4f39b4ff47adcb400a3e4b8857b040e06651adb))
- **website:** load the hero Studio diagram as an image, inline it on demand ([d2bc63d](https://github.com/dumbdiagrams/dumb-diagrams/commit/d2bc63d3af4763033f0287acd94ad56064541732))
- Studio: dialogs from the design boards ([68613f8](https://github.com/dumbdiagrams/dumb-diagrams/commit/68613f8a3615c10aed20f462d9b4430aa1b40ff1))
- Studio: rail key hints, canvas items count, tab icons, dotted canvas ([e5881df](https://github.com/dumbdiagrams/dumb-diagrams/commit/e5881dfdce7bf6dc04eeb31490dbcbc3aaceb426))
- Studio: connector drawer from the design boards ([133c9e1](https://github.com/dumbdiagrams/dumb-diagrams/commit/133c9e1a03c9b345f9013fa6190df892ebd15b35))
- Studio: inspector from the design boards ([15bc6f2](https://github.com/dumbdiagrams/dumb-diagrams/commit/15bc6f2f2c527a671dd5e739bb3eef5f8660d16b))
- Studio: drawers from the design boards ([6e64df2](https://github.com/dumbdiagrams/dumb-diagrams/commit/6e64df260c4924da67177b8cc7671a14e5dca25b))
- Hero journey: advance shortly after the prompt finishes typing ([128a5df](https://github.com/dumbdiagrams/dumb-diagrams/commit/128a5df5426d6c6103c0b06cbadf2af46a6e8ce3))
- Hero journey: advance shortly after the terminal finishes ([830c081](https://github.com/dumbdiagrams/dumb-diagrams/commit/830c08135d776a9032bdcfd7e232b9a352c8d835))

### Fixed

- **studio:** explain the selection count on the Export button ([8bf52e3](https://github.com/dumbdiagrams/dumb-diagrams/commit/8bf52e3f68443d3fd2f1d8bbcbe6002307cec21a))
- **studio:** close Canvas items after picking an item ([2d107c7](https://github.com/dumbdiagrams/dumb-diagrams/commit/2d107c7b22ba3ff10bf6f96bf59edfe8bc3293a6))
- **studio:** say that auto-save starts once the diagram has a file ([5800e67](https://github.com/dumbdiagrams/dumb-diagrams/commit/5800e67c91a94ac580b9a07448009e62a343540f))
- **studio:** let typing replace the default text of a new text item ([07de5bf](https://github.com/dumbdiagrams/dumb-diagrams/commit/07de5bfd6eebd8cd83afccb80cafd765463843f2))
- **studio:** merge the two zoom percentages and keep 100% below the toolbar ([5a95015](https://github.com/dumbdiagrams/dumb-diagrams/commit/5a950159b9db8ef7b81121165a8484062592b729))
- **studio:** make connection ports easier to hit ([5dd2f99](https://github.com/dumbdiagrams/dumb-diagrams/commit/5dd2f99eca28f20279a98765f084e33759845612))
- **studio:** explain on screen why catalog items are dimmed ([2ffb468](https://github.com/dumbdiagrams/dumb-diagrams/commit/2ffb4686dd93e818417d7b0b56bbfb3c2e68ab40))
- **studio:** stop drags from selecting interface text ([33787f6](https://github.com/dumbdiagrams/dumb-diagrams/commit/33787f64ddd891dba659cb9ef18843bf0502a680))
- **studio:** enlarge connector colour swatches for touch ([4bb4643](https://github.com/dumbdiagrams/dumb-diagrams/commit/4bb4643f8256721540905339b200ec2613594056))
- **studio:** fit the toolbar and side panels on tablet and phone widths ([62790d8](https://github.com/dumbdiagrams/dumb-diagrams/commit/62790d8a75520084fddfa1c6d57c4c5ef6cdbe9a))
- **studio:** number duplicate tabs and show when more tabs are off screen ([9a6cf63](https://github.com/dumbdiagrams/dumb-diagrams/commit/9a6cf63e09aef447a151e89da3284d79094d591e))
- **studio:** make recycle bin entries tellable apart ([8b86dff](https://github.com/dumbdiagrams/dumb-diagrams/commit/8b86dffd375176d12ee7760ca88263715bebd4df))
- **studio:** keep the welcome actions visible in short or narrow windows ([a24ef74](https://github.com/dumbdiagrams/dumb-diagrams/commit/a24ef747080f70276512fb50ac6f47764e496e15))
- **studio:** keep the export dialog buttons in view ([ec1ab39](https://github.com/dumbdiagrams/dumb-diagrams/commit/ec1ab3956a838354a1eb76a2dfc63f2bfc5aae4c))
- **studio:** make a disabled Export button look disabled ([41b00ca](https://github.com/dumbdiagrams/dumb-diagrams/commit/41b00caf4513275898a1b9b4c60e22b6596a130e))
- **studio:** keep layer rows inside the Layers panel ([6867706](https://github.com/dumbdiagrams/dumb-diagrams/commit/6867706d392d1b6a20f2bd6e8d0b01649f19d5d3))
- **studio:** add the service when a catalog card is dragged by its icon ([6d9619f](https://github.com/dumbdiagrams/dumb-diagrams/commit/6d9619f39a77ac90817ecd1795d9b5eabf1d081e))
- **studio:** say why adding, saving and exporting are blocked by a source error ([be52074](https://github.com/dumbdiagrams/dumb-diagrams/commit/be5207442461ef9e6e19635b093bfbea7c74545c))
- **studio:** leave the full diagram copy out of selection exports ([c15540a](https://github.com/dumbdiagrams/dumb-diagrams/commit/c15540afb06e2a1d4ad5fd8d36b106587bb74120))
- **studio:** name items instead of ids in diagram warnings ([43508d9](https://github.com/dumbdiagrams/dumb-diagrams/commit/43508d9beeb797868669b6d764cdd89be234ea2e))
- **studio:** drop selected items that undo has removed ([44c58a6](https://github.com/dumbdiagrams/dumb-diagrams/commit/44c58a677cfca6e697bee593cb2d8037fb39df14))
- **studio:** delete a removed connector's route with it ([90d943e](https://github.com/dumbdiagrams/dumb-diagrams/commit/90d943ee9b7a577813dc1d76e42ba9e2a1e2b18c))
- **runtime:** make empty boundaries wide enough for their titles ([aa7868e](https://github.com/dumbdiagrams/dumb-diagrams/commit/aa7868e7d239d445dd8907fd0e86d1414c93637f))
- **studio:** keep a tab's name while its source is unfinished ([5ff9ee3](https://github.com/dumbdiagrams/dumb-diagrams/commit/5ff9ee34577b34bf8df438e50987a8c180b08ca6))
- **studio:** close one thing per Escape and scope the canvas context menu ([0df9c00](https://github.com/dumbdiagrams/dumb-diagrams/commit/0df9c00d75aa5f005ad39626a81d0e1e957e241f))
- **studio:** call items by their display names, numbering identical ones ([8de4b05](https://github.com/dumbdiagrams/dumb-diagrams/commit/8de4b05e6e0164cef66c15aeba6162035fbac81a))
- **studio:** place added and duplicated items in free, visible space ([22c43a1](https://github.com/dumbdiagrams/dumb-diagrams/commit/22c43a1a5cf2da74a33f173af8d899199ce77424))
- **studio:** give tabs and toolbar more room in narrow windows ([5f5b703](https://github.com/dumbdiagrams/dumb-diagrams/commit/5f5b703e7ac03dedb7d0721dce963eba2a0157b6))
- **studio:** keep the export format menu reachable in short windows ([f1e2e73](https://github.com/dumbdiagrams/dumb-diagrams/commit/f1e2e73c674661d202067a9a5964782e969ecd2c))
- **runtime:** measure wide glyphs when sizing labels and boundaries ([adeec7e](https://github.com/dumbdiagrams/dumb-diagrams/commit/adeec7ec7e020ef33dc5efd4c05f0ef995664848))
- **website:** stop the homepage overflowing sideways on narrow screens ([988ddd3](https://github.com/dumbdiagrams/dumb-diagrams/commit/988ddd31adf545ea3b2319d946bff409682ad45a))
- **deps:** patch vulnerable lint tooling dependencies ([b7bffe5](https://github.com/dumbdiagrams/dumb-diagrams/commit/b7bffe56b365b9089c1cee351026930f50c4f83d))
- **studio:** preserve layout when copying and duplicating selections ([b9b6242](https://github.com/dumbdiagrams/dumb-diagrams/commit/b9b624287cf1798ffb0f3ad725b33c7270d52763))
- **studio:** match export previews to the selected settings ([f8e4f9f](https://github.com/dumbdiagrams/dumb-diagrams/commit/f8e4f9fc0b1ddb177eb76e1604a624539186041a))
- **studio:** improve inspector labels and modal IDs ([59e8416](https://github.com/dumbdiagrams/dumb-diagrams/commit/59e8416f80e15ebb47eb2c8f8c543732528a40e5))
- **studio:** reuse the workspace IndexedDB connection ([3b85d17](https://github.com/dumbdiagrams/dumb-diagrams/commit/3b85d170d9e7ac6a6a603a09e039e8c63edbb5c2))
- update asset budget and source manifest exclusions ([4cb2ce2](https://github.com/dumbdiagrams/dumb-diagrams/commit/4cb2ce20be9db102b57834feb460c9fb803878d9))
- **website:** replay the terminal on Watch again ([9e7bdf2](https://github.com/dumbdiagrams/dumb-diagrams/commit/9e7bdf20425f8b301137a0f6dc92f0822499b13c))
- **studio:** scroll long source lines sideways in the Source panel ([9665e3d](https://github.com/dumbdiagrams/dumb-diagrams/commit/9665e3d142b12893ca79b778034d4d6b4fbbb241))
- **studio:** start a new connector from other ports on a selected connector's node ([f5445bb](https://github.com/dumbdiagrams/dumb-diagrams/commit/f5445bbdce58d072d9f5287492ea5902e90b8e04))
- **studio:** never draw the previous tab's diagram under a new tab ([8fae203](https://github.com/dumbdiagrams/dumb-diagrams/commit/8fae20319430925423e0d03e9abd25fcc8ccf13e))
- **studio:** keep the welcome setup card clear of the close button ([9e5088b](https://github.com/dumbdiagrams/dumb-diagrams/commit/9e5088b860d67798d2196c336814a3a28da352a8))
- **studio:** close a drawer with one click on its rail icon ([85a513f](https://github.com/dumbdiagrams/dumb-diagrams/commit/85a513fa13c40bd03caaa3d40645f3b52a9e9e44))
- **studio:** allow horizontal scrolling in the Source panel ([73c234a](https://github.com/dumbdiagrams/dumb-diagrams/commit/73c234a0df377fef2d92cd93f6e8dd492a0d5782))
- **studio:** keep routing warnings out of the Source panel and make them actionable ([6a794fc](https://github.com/dumbdiagrams/dumb-diagrams/commit/6a794fc5f846f86cfa1a3d913568ab3f3c5d59de))
- **studio:** label edits keep the icon and connectors in place; main label first ([9980a24](https://github.com/dumbdiagrams/dumb-diagrams/commit/9980a24176dc457d5846c3c77028aaa5f24c3964))
- **studio:** connector segment drags move in fine steps from their start ([d73c1d0](https://github.com/dumbdiagrams/dumb-diagrams/commit/d73c1d0e3c2193e6aefbcd863b94de8f7c030706))
- **studio:** label flip no longer discards pinned connector routes ([3c8ab64](https://github.com/dumbdiagrams/dumb-diagrams/commit/3c8ab644af98e9952ae39a4ac01b6cfa72c0a838))
- **studio:** flipping a resource label no longer reflows the diagram or reroutes connectors ([9a2ada9](https://github.com/dumbdiagrams/dumb-diagrams/commit/9a2ada91224692c0eb1ae597160e4c93ec753173))
- **studio:** drop the category picker from the Boundaries drawer ([42f2b3e](https://github.com/dumbdiagrams/dumb-diagrams/commit/42f2b3ef798b86016f66d067e641646bbc40fa3c))
- **docs:** the sidebar fits the window and scrolls inside itself on short screens ([2aab3ab](https://github.com/dumbdiagrams/dumb-diagrams/commit/2aab3abb1fc7120265867af9ca9e51c0a143f090))
- **website:** step 2 progress bar waits for the editor reveal; one continuous nav underline ([2e5734c](https://github.com/dumbdiagrams/dumb-diagrams/commit/2e5734c79a0a3dc53eae99737678ed735d4a487d))
- **studio:** keep e2e contracts after the restyle ([f8da82c](https://github.com/dumbdiagrams/dumb-diagrams/commit/f8da82c2951f02c1186393132e74427d0d0c38d1))
- **studio:** keep every connector end on a visible dot and pick the dot you aim at ([376cdbb](https://github.com/dumbdiagrams/dumb-diagrams/commit/376cdbbd06e403204dac7760918417f062cb3556))
- **studio:** group into the boundary that already encloses the selection ([eae8141](https://github.com/dumbdiagrams/dumb-diagrams/commit/eae81410ec7a20e0a3babbdedf5dfe0c33f9c716))
- **studio:** show every preset in the text size dropdown ([41b27c7](https://github.com/dumbdiagrams/dumb-diagrams/commit/41b27c754f4cfbced2faa975bbcd842b47acd3c4))
- **studio:** keep the icon fixed when its label moves above or below ([ccb5f1a](https://github.com/dumbdiagrams/dumb-diagrams/commit/ccb5f1a0e33564cf14987347254f8195109fa6f8))
- **website:** keep the hero mockups readable on narrow screens ([6917e9d](https://github.com/dumbdiagrams/dumb-diagrams/commit/6917e9dc13ea81381a0218dfa7917fecad12dee5))

### Documentation

- **website:** clarify manual editing and provider support ([cb5b02b](https://github.com/dumbdiagrams/dumb-diagrams/commit/cb5b02bd8ff82a02f12000ce545d9930e04ae384))
- **project:** refresh Studio and contributor reference ([aebd77d](https://github.com/dumbdiagrams/dumb-diagrams/commit/aebd77dc6b58201f5555689cf326b9e399196a71))
- **website:** reword the coding agent FAQ answer ([22a7afa](https://github.com/dumbdiagrams/dumb-diagrams/commit/22a7afac34a4c1fdfb1ec9cc553cd3551512ee2c))
- **website:** complete the privacy notice ([385101e](https://github.com/dumbdiagrams/dumb-diagrams/commit/385101e5eac66eb6cd94b8d5a8dca80a05fc62be))

### Tests

- **canvas:** add hover outline test for boundary dragging interactions ([0a55646](https://github.com/dumbdiagrams/dumb-diagrams/commit/0a55646104cdc77ed70df4f0781d103059dc574a))
- **website:** enhance diagram and metadata tests for homepage previews ([6eb6c59](https://github.com/dumbdiagrams/dumb-diagrams/commit/6eb6c59f9d061353a1197680cfd461f72d375eac))
- **studio:** cover the manual authoring fixes ([a9f1e63](https://github.com/dumbdiagrams/dumb-diagrams/commit/a9f1e63a1ee211d552dc49695f61f4181ff191a5))
- **studio:** follow the current canvas navigator label ([6a8c739](https://github.com/dumbdiagrams/dumb-diagrams/commit/6a8c739e5afa7afbbe8571d21825bd76bec06cc4))
- **runtime:** resolve Vitest entry points from source ([17f6ab9](https://github.com/dumbdiagrams/dumb-diagrams/commit/17f6ab937046a028d16aea407c89bdd5eb8325e8))
- **studio:** fail the hosted build check on analytics references ([d63d4f6](https://github.com/dumbdiagrams/dumb-diagrams/commit/d63d4f6e85f4e2a577698616a51478b7797aa6bd))
- **studio:** the Boundaries drawer has no category picker ([ca162fd](https://github.com/dumbdiagrams/dumb-diagrams/commit/ca162fd4c1287d9080b0f0dd49d5bdbaed424954))
- **studio:** rewiring snaps to the middle dot when the pointer lands slightly off it ([003258e](https://github.com/dumbdiagrams/dumb-diagrams/commit/003258e4b358b8cfaed8441d8692ca69b8616747))

## [0.3.1] - 2026-11-13

### Added

- **browser-compatibility:** add browser compatibility notice (#28) ([3fe1191](https://github.com/dumbdiagrams/dumb-diagrams/commit/3fe1191bd4213105b18c8acc1d865a6ff56d8f71))
- **website:** svg-improvements-for-the-social-cards-and-articles (#25) ([e1df996](https://github.com/dumbdiagrams/dumb-diagrams/commit/e1df996303ef0da26e075a5f70d5d562bb10f462))

### Changed

- **deps-dev:** bump the development group with 13 updates (#26) ([83bd454](https://github.com/dumbdiagrams/dumb-diagrams/commit/83bd454654320a9dbf77eb47ba7383cc83367538))
- **docs:** update DrawingExtractionExample and related documentation (#24) ([0a34074](https://github.com/dumbdiagrams/dumb-diagrams/commit/0a34074eae218db4d4743d7af3e1018b35aae61f))

## [0.3.0] - 2026-11-13

### Added

- **manifest:** update source manifest to include new Playwright configurations and test paths ([3474044](https://github.com/dumbdiagrams/dumb-diagrams/commit/34740444ac4214945750883b319d090cb6c6e00e))
- **ci:** add CI checks for website and update pre-push hooks to include website tests ([dcc9a33](https://github.com/dumbdiagrams/dumb-diagrams/commit/dcc9a33494c8f73de5a16c2af9f72204915ac555))
- **website:** improve examples and interactive experience ([bdc13a2](https://github.com/dumbdiagrams/dumb-diagrams/commit/bdc13a2af538d174b7c7b0d3920295d25d4373a5))
- **studio:** expand annotation font size controls ([bad52d7](https://github.com/dumbdiagrams/dumb-diagrams/commit/bad52d79fb026d193fbf332dc904420fa813b944))
- **studio:** size notes to their text and place them beside what they describe ([a2dae1e](https://github.com/dumbdiagrams/dumb-diagrams/commit/a2dae1e597ad14b7b1de1244f9ef929ed5e17511))
- **studio:** preset pastel note themes with sky default and rose option ([df5ad24](https://github.com/dumbdiagrams/dumb-diagrams/commit/df5ad2482e10e3205314181e6093738beda65ffd))
- **studio:** live-sync and autosave linked diagram files ([5861f25](https://github.com/dumbdiagrams/dumb-diagrams/commit/5861f251b78998c499f61a2c62582ca2bf0351c8))
- **studio:** adapt chrome and side panels for narrow viewports ([2515e1c](https://github.com/dumbdiagrams/dumb-diagrams/commit/2515e1c94091be1f9d43e9e8213744525316f4a2))

### Changed

- **annotation-themes:** replace assertThemeContrast with inline contrast checks for annotation themes ([72dcde6](https://github.com/dumbdiagrams/dumb-diagrams/commit/72dcde604569b37081ecbe127fd6c2c575e56cd6))
- **studio:** rename resize fit helper ([13a1b02](https://github.com/dumbdiagrams/dumb-diagrams/commit/13a1b02b864091edcae7d5fdcc73c326a81acaa6))
- **examples:** update example loading logic and enhance landing page examples (#21) ([d0311c4](https://github.com/dumbdiagrams/dumb-diagrams/commit/d0311c4175731d5f639cc1c65e64d481d02e85ee))

### Fixed

- **contributing:** clarify pre-push checks to run only on main branch and update documentation ([7e277df](https://github.com/dumbdiagrams/dumb-diagrams/commit/7e277df0bfda003ef3e04d06b6923d037be2a110))
- **studio:** show connecting state instead of Browser only while linking a file ([0972318](https://github.com/dumbdiagrams/dumb-diagrams/commit/097231877293d2acf39f310f7171eb6a04a23408))
- **studio:** place file sync badge next to the filename ([5328a02](https://github.com/dumbdiagrams/dumb-diagrams/commit/5328a02501973aeca71a2605e5207ef6e8e0ab5c))
- **studio:** request read-write access when opening linked files ([4dbb9fb](https://github.com/dumbdiagrams/dumb-diagrams/commit/4dbb9fb638f8aebed84a2904ddea06a044555c0d))
- **studio:** edit and resize annotations directly on canvas ([67a42d9](https://github.com/dumbdiagrams/dumb-diagrams/commit/67a42d9597e8076f2ccfd094ef1d002590ebf4f9))
- **runtime:** fit and place styled annotations without clipping ([2764572](https://github.com/dumbdiagrams/dumb-diagrams/commit/2764572bfa9f9b57e9298ab71c76f0335a290758))
- **cli:** require native sequence badges for numbered flows ([63a808e](https://github.com/dumbdiagrams/dumb-diagrams/commit/63a808eee902ee0faf685af38adbce9307a5b506))

### Documentation

- **cli:** document the dgm command shorthand ([906ff7f](https://github.com/dumbdiagrams/dumb-diagrams/commit/906ff7f907b3eda1b6a4f8141b68c9e14c438da4))
- **website:** describe Studio file linking and sync in guide ([29d424c](https://github.com/dumbdiagrams/dumb-diagrams/commit/29d424c6ddd23019b1f7f575ea09790deead6397))
- **cli:** document linked file live sync and autosave ([5944437](https://github.com/dumbdiagrams/dumb-diagrams/commit/5944437422af308aa68fe28cc9f471206c0b7407))

### Tests

- **studio:** share regressions across local and hosted builds ([b44f4b5](https://github.com/dumbdiagrams/dumb-diagrams/commit/b44f4b52d00ff27ad4668af9f7d5ab428387b4a8))

## [0.2.4] - 2026-11-09

### Changed

- **cli:** enhance version footer and update check logic for CLI (#19) ([abcf2f7](https://github.com/dumbdiagrams/dumb-diagrams/commit/abcf2f7f014e76fd8a4ea746ccd7bcec69526c0a))
- Generate release notes automatically from commit history and reject empty release changelogs.

## [0.2.3] - 2026-11-09

### Changed

- **release:** enhance release workflow with coordination steps (#18) ([ad0242a](https://github.com/dumbdiagrams/dumb-diagrams/commit/ad0242a5dc0ad9db91da132e915134b6b33921a7))
- **ci:** speed up CI and add CLI update notice (#16) ([539efd1](https://github.com/dumbdiagrams/dumb-diagrams/commit/539efd1cbf48a7f5b9ea95b3e8e8bcb53ddf952f))

## [0.2.2] - 2026-11-09

### Changed

- **release:** automate release flow (#14) ([9c47285](https://github.com/dumbdiagrams/dumb-diagrams/commit/9c472851033d655b3766a5101b627f0ac5a9bdd0))
- **cli:** instruction-cli-minor-fix (#13) ([b7c5c97](https://github.com/dumbdiagrams/dumb-diagrams/commit/b7c5c97795dedb95a2830fa425d2c8251eb326aa))

## [0.2.1] - 2026-11-08

### Added

- Add a static hosted Studio build with browser onboarding, privacy details,
  and an optional guided tour.
- Add Studio documentation and license-credit links, plus drag-and-drop
  `.dgm` import.
- Recommend hosted Studio in the CLI while keeping the bundled local Studio.

### Changed

- Improve manual diagram recovery, custom item naming, provider grammar
  feedback, and save, help, and recycle-bin interactions.
- Remove URL-sharing export and keep diagram privacy commitments visible in
  Studio and the website.

## [0.1.1] - 2026-11-06

### Fixed

- Allow up to 15 minutes for npm registry propagation, with bounded requests,
  clear diagnostics, and verification-only recovery.
- Fail immediately if the published artifact integrity does not match.

### Added

- Display the installed version in CLI help and Studio startup output.
- Show a discreet version label in the Studio footer.

## [0.1.0] - 2026-11-06

First public release of the `create-dumb-diagrams` npm package.

### Added

- The `dumbdiagrams` CLI (`dgm` shorthand) with `init`, `studio`, `validate`,
  `format`, and `render`.
- Studio, a local editor for portable `.dgm` files, bundled with the CLI
  together with catalog icons and example templates.
- Portable `.dgm` source format 1 (`dgm 1` header) with AWS, Azure, GCP, and
  cloud-agnostic grammars, a strict parser that reports line and column, and a
  canonical formatter.
- Per-provider validation warnings, starting with `managed-service-in-network`.
- `validate` accepts several files and `--strict` fails on warnings.

### Notes

- v0.1 is desktop-focused and does not promise a mobile editor layout.
- Licensed AGPL-3.0-only. Provider icon redistribution remains governed by
  [ICON-NOTICES.md](./ICON-NOTICES.md).
