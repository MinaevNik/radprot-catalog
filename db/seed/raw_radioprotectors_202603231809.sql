INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('2,4-Dinitrophenol',1.14,20.0,0.5,'Высокий','Разобщители митохондриального дыхания','https://sci-hub.ru/https://www.tandfonline.com/doi/abs/10.1080/09553006214550381','Эксперименты проводились на взрослых белых мышах, самцах и
самках, массой около 20-30 г.','25 мг/кг','γ-излучение'),
	 ('Caffeine',1.21,367.0,5.0,'Высокий','Азот-кислородные гетероциклы','https://www.researchgate.net/profile/Sergey-Gudkov/publication/221896716_Caffeine_modifies_effects_of_X-ray_action_on_mice_after_exposure_to_radiation_and_exhibits_radioprotective_properties/links/0c96052e242706c0d5000000/Caffeine-modifies-effects-of-X-ray-action-on-mice-after-exposure-to-radiation-and-exhibits-radioprotective-properties.pdf + https://pubmed.ncbi.nlm.nih.gov/27461039/','Мыши, самцы','45 мг/кг','Рентгеновское (X-ray)'),
	 ('Дендрофуллерен',1.22,5000.0,5.0,'Средний','','https://www.sciencedirect.com/science/article/abs/pii/S1214021X14600442','Мыши','300 мг/кг','Рентгеновское (X-ray)'),
	 ('PrC-210',1.6,504.0,5.0,'Средний','','https://onlinelibrary.wiley.com/doi/abs/10.1002/med.21386','Мыши','-','γ-излучение'),
	 ('DMA ',1.28,2000.0,5.0,'Средний','','https://onlinelibrary.wiley.com/doi/abs/10.1002/med.21386','Мыши','-','γ-излучение'),
	 ('Ibuprofen',1.05,636.0,2.0,'Средний','Противовоспалительные средства','https://onlinelibrary.wiley.com/doi/abs/10.1211/00223570254','Мыши и хомяки','-','Рентгеновское (X-ray)'),
	 ('Ascorbic Acid',1.02,11900.0,23.0,'Высокий','Антиоксиданты / Витамины','https://academic.oup.com/jrr/article/48/5/369/1012143?login=false','Мыши, самцы Swiss albino','100 мг/кг ','γ-излучение'),
	 ('Caffeic Acid',1.15,2000.0,2.5,'Высокий','Полифенолы','https://pmc.ncbi.nlm.nih.gov/articles/PMC6844585/','Мыши, самки C57BL/6, 6 недель','20 мг/кг','γ-излучение'),
	 ('Aspirin',1.08,200.0,0.3,'Высокий','Противовоспалительные средства','https://d1wqtxts1xzle7.cloudfront.net/123218612/85ebc06014c1975e2eb9225eb25272ca207a-libre.pdf?1749563460=&response-content-disposition=inline%3B+filename%3DThe_effect_of_acetylsalicylic_acid_as_a.pdf&Expires=1771275389&Signature=WDMUUBGKmWm69kMwxPpzprJZfRPKLvjgs3YHBNjFzKrjbyR8iNg5IX18hc-QhYoWJvxic4EL056Je7Ww4A6UBvOZt7zrYKk9U8l2DGqQaiL3D7EYwWxUC3yR1AKEbM4NLAMYU9Fityq7yYOnBwUuQ2OHV6eCZFR9uP48Ku1ALUM2PpkLzKKkzFXEX3PiqopztyXgUWRiAZGjheqJ-PY9xRhxpWupCrugYf2MeaCdUPZpNgZ7cEbf7MGf1mz55wRgITmtFCVMFnHc7ZdgY7~wwek~bYR4fqPixxlEKW-AYo~YMW2YdzHH3wsnG~zWy~V1aGi3hO7cQxzk6qxzwSbRrQ__&Key-Pair-Id=APKAJLOHF5GGSLRBV4ZA','Крысы','25 мг/кг','γ-излучение'),
	 ('Carnosine',1.25,5000.0,2.0,'Высокий','Дипептиды','https://www.scielo.br/j/jaos/a/93HbHhx9sVy9v6Y796ppC4m/?lang=en&format=html#top','Крысы, самцы Wistar','150 мг/кг','γ-излучение');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('Minocycline',1.3,4000.0,14.0,'Низкий','Антибиотики / Противогрибковые','https://iv.iiarjournals.org/content/26/5/743.short','Мыши, самки C57BL','45 мг/кг','γ-излучение'),
	 ('Catechin',1.18,10000.0,3.0,'Средний','Полифенолы / Флавоноиды','https://www.researchgate.net/profile/Amitava-Khan-2/publication/239524762_Radiation_Protection_by_Major_Tea_Polyphenol_Epicatechin/links/53e206de0cf2d79877a9ffae/Radiation-Protection-by-Major-Tea-Polyphenol-Epicatechin.pdf','Мыши, самцы Swiss albino','100 мг/кг','γ-излучение'),
	 ('Quercetin',1.11,160.0,3.5,'Средний','','https://www.researchgate.net/profile/Amitava-Khan-2/publication/239524762_Radiation_Protection_by_Major_Tea_Polyphenol_Epicatechin/links/53e206de0cf2d79877a9ffae/Radiation-Protection-by-Major-Tea-Polyphenol-Epicatechin.pdf','Мыши, самцы Swiss albino','20 мг/кг','γ-излучение'),
	 ('4''-O-Methylcatechin',1.22,8000.0,4.5,'Средний','Полифенолы / Флавоноиды','-','-','-','-'),
	 ('4-Phenylbutyric Acid',1.28,4500.0,1.2,'Высокий','Жирные кислоты и их производные','-','-','-','-'),
	 ('Penta-O-galloyl-beta-D-glucose',1.32,5000.0,2.8,'Средний','Полифенолы','https://onlinelibrary.wiley.com/doi/abs/10.1002/ptr.2430','Мыши C57BL/6','25 мг/кг','γ-излучение'),
	 ('Lithium Chloride',1.35,1000.0,21.0,'Низкий','Неорганические и координационные соединения','https://link.springer.com/article/10.1007/s004110050063','Мыши, самцы Swiss albino','40 мг/кг','γ-излучение'),
	 ('Cyclosporine',1.4,2300.0,19.0,'Низкий','Антибиотики / Противогрибковые','https://link.springer.com/article/10.1007/s11356-017-1146-0','Крысы, самцы Sprague-Dawley','25 мг/кг','γ-излучение'),
	 ('Epoprostenol',1.45,5000.0,0.1,'Очень высокий','Простагландины и аналоги','https://onlinelibrary.wiley.com/doi/abs/10.1111/j.1399-6576.2009.02018.x','эндотелиальные клетки аорты крупного рогатого скота','10 мкг/мл','γ-излучение'),
	 ('Fullerene',1.5,5000.0,6.0,'Очень низкий','Углеродные наноструктуры','https://www.sciencedirect.com/science/article/abs/pii/S1214021X14600442','Крысы','100 мг/кг','γ-излучение');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('Gallic Acid',1.15,5000.0,1.5,'Высокий','Полифенолы','https://d1wqtxts1xzle7.cloudfront.net/100175159/GALLIC_BioMedRes_2013_GG-libre.pdf?1679532990=&response-content-disposition=inline%3B+filename%3DRadioprotective_Effects_of_Gallic_Acid_i.pdf&Expires=1770127349&Signature=GSQmEyvwzTML8j6~v2CS8OJVTB2vIwQoMnYjjgCayR4yHCTGaykGucrXxBvxomj46z3Vqht58WT0CIggXX6ZUXrKE5Q3BVO~aBBrRvDMEPb8AWm4kbGeVyJpi72VOiL8-~roQ1L-PuVHCUZUgj~LkqkNsRpx0Fm7ZpWkQXalJaSdCw5myQgEF6CmrhjP7CXfdmcfcozIAzes~q56T4ljttYevp90CQuZebH7AnaBh00IQ8b1QNnaVWCqqAogpsCuI0nMN3aMa9rahe9BPDCFAbJH26pvAflkqSTnNSb-0G-e7cr6zb0JR4zG7WsXTDQ3LJgRapeBRI9Z6GGjQ4rdCw__&Key-Pair-Id=APKAJLOHF5GGSLRBV4ZA','Мыши, самцы Swiss albino','100 мг/кг','γ-излучение'),
	 ('Metformin',1.2,1000.0,6.2,'Высокий','Бигуаниды','https://www.pharmafocuseurope.com/researchinsights/radioprotective-effect-of-the-anti-diabetic-drug-metformin','Мыши, самцы','200 мг/кг','γ-излучение'),
	 ('Indirubin',1.25,3000.0,4.0,'Низкий','Бис-индолы','https://www.sciencedirect.com/science/article/pii/S0944711309001317','Мыши BALB/c','195 мг/кг','Электронный пучок (9 МэВ)'),
	 ('Kaempferol',1.18,3500.0,12.0,'Средний','Полифенолы / Флавоноиды','https://www.tandfonline.com/doi/abs/10.1080/09553002.2022.2094015','Крысы, самцы Wistar albino','10 мг/кг','γ-излучение'),
	 ('Sodium Butyrate',1.15,5000.0,0.5,'Очень высокий','Жирные кислоты и их производные','https://journals.lww.com/nrronline/fulltext/2019/14090/Sodium_butyrate_prevents_radiation_induced.17.aspx','Мыши, самцы C57BL/6','600 мг/кг','рентгеновское (X-ray)'),
	 ('Spermidine',1.28,600.0,2.0,'Высокий','Полиамины','https://www.tandfonline.com/doi/abs/10.1080/09553009514551561','Плазмидная ДНК pBR322','r  ≈ 1.0 (в 1 мM буфере)','Быстрые нейтроны 40 Гр'),
	 ('Cholecalciferol',1.1,50.0,100.0,'Очень низкий','Стероиды / Терпены','https://apcz.umk.pl/JEHS/article/view/68325','Мыши','10 мг/кг','γ-излучение'),
	 ('Tempol',1.45,800.0,0.3,'Очень высокий','Азот-кислородные гетероциклы','https://www.sciencedirect.com/science/article/pii/S0891584996005564','Мыши C3H','275 мг/кг','Электроны 9 МэВ'),
	 ('Irsogladine',1.22,5000.0,6.0,'Средний','Производные гуанидина','https://europepmc.org/article/med/1481123','-','-','-'),
	 ('Tetrachlorodecaoxide',1.3,2000.0,1.0,'Высокий','Хлор-кислородное соединение','https://radiation-research.kglmeridian.com/view/journals/rare/139/2/article-p226.xml','-','-','-');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('Calcium Alginate',1.05,5000.0,100.0,'-','Полисахариды','https://academic.oup.com/rpd/article-abstract/153/1/47/1654141?login=false','-','-','-'),
	 ('D-Galacturonic Acid Sodium Salt',1.08,5000.0,1.5,'Высокий','Полисахариды','https://www.researchgate.net/profile/Djamel-Tahtat/publication/312306498_The_Radiation_Chemistry_of_Polysaccharides/links/5caf3e16299bf120975de2ad/The-Radiation-Chemistry-of-Polysaccharides.pdf','-','-','-'),
	 ('Cystaphos',1.55,200.0,3.0,'Высокий','Тиолы и предшественники','https://www.sciencedirect.com/science/article/abs/pii/0165799284900575','-','-','-'),
	 ('N-Acetyl-Ser-Asp-Lys-Pro',1.25,1000.0,0.2,'Очень высокий','Пептиды','https://pubmed.ncbi.nlm.nih.gov/9111424/','Собаки','500 мкг/кг','γ-излучение'),
	 ('Prolycopene',1.08,5000.0,24.0,'Низкий','Каротиноиды и терпены','https://agro.icm.edu.pl/agro/element/bwmeta1.element.agro-e15a5315-b6b0-43e0-bccc-beda4a610cfc','Крысы ','5 мг/кг','γ-излучение'),
	 ('Velaresol',1.32,800.0,6.0,'Средний','Азот-кислородные гетероциклы','-','-','-','-'),
	 ('U-74389G Maleate',1.65,350.0,4.5,'Высокий','Лазароиды (SOD-миметики)','https://www.researchgate.net/profile/Constantinos_Tsompos/publication/321773605_The_Effect_of_the_Antioxidant_Drug_U-74389g_on_Uterus_Congestion_During_Ischemia_Reperfusion_Injury_in_Rats/links/5a7b04190f7e9b41dbd726c6/The-Effect-of-the-Antioxidant-Drug-U-74389g-on-Uterus-Congestion-During-Ischemia-Reperfusion-Injury-in-Rats.pdf','Крысы Wistar albino','10 мг/кг','-'),
	 ('Trans-2-Hexenyl Salicylate',1.02,5000.0,1.2,'Высокий','Сложные эфиры','-','-','-','-'),
	 ('3-Benzylidene Camphor',1.04,5000.0,2.0,'Высокий','Солнцезащитные фильтры','-','-','-','-'),
	 ('Irsogladine Maleate',1.22,5000.0,6.0,'Средний','Производные гуанидина','https://link.springer.com/article/10.1007/s00520-006-0050-9','Люди','4 мг/день','Химиотерапия');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('Sodium Alginate',1.05,5000.0,100.0,'-','Полисахариды','https://onlinelibrary.wiley.com/doi/abs/10.1002/app.50369','Плёнки из альгината натрия','-','γ-излучение'),
	 ('Gsh-Mee',1.38,1500.0,1.5,'Очень высокий','Тиолы и предшественники','https://www.pnas.org/doi/abs/10.1073/pnas.81.15.4732','Лимфоидные клетки человека','5 мМ','γ-излучение'),
	 ('Amifostine',1.3,1500.0,0.8,'Очень высокий','Тиолы и предшественники','https://www.sciencedirect.com/science/article/abs/pii/S1214021X14600442','Мыши','300 мг/кг','γ-излучение'),
	 ('Amifostine',2.39,764.0,0.8,'Очень высокий','Тиолы и предшественники','https://www.sciencedirect.com/science/article/abs/pii/S1214021X14600442','Мыши','100 мг/кг','γ-излучение'),
	 ('Glutathione Reduced Ethyl Ester',1.35,2000.0,1.8,'Высокий','Тиолы и предшественники','https://www.pnas.org/doi/abs/10.1073/pnas.81.15.4732','Лимфоидные клетки человека','5 мМ','γ-излучение'),
	 ('Homocysteine Thiolactone',1.12,200.0,3.5,'Высокий','Тиолы и предшественники','https://www.sciencedirect.com/science/article/abs/pii/016781409501543P','Мыши C3H','250 мг/кг','γ-излучение'),
	 ('Hydroquinone',1.05,320.0,2.0,'Высокий','Полифенолы','https://d1wqtxts1xzle7.cloudfront.net/43041843/Hydroquinone_paper_published_online-libre.pdf?1456393906=&response-content-disposition=inline%3B+filename%3DFree_Radical_Scavenging_and_Radioprotect.pdf&Expires=1772563154&Signature=FtWF3Hf6TnHSKG5bsIJK~Xc6q9fB6C9vlsMCDquo13-3NqGhMjdJfrdAUJWShMASvFG6yOFQnDukJS7SpMfQaNh4yjx5MCitbEgpGmQZjNHOyC6yAVQOxGlC1yPbbF65VJYOrj52whl85Ak6Y-a3r9NsjESGt7em2b1RSvOx55To4jKbzMTrQ~JPJDF4KWaKcs23CFOuZ3f71oneDD3FrHCOTegZz81G~hevV~KPYZuZrmLO6EmoGsQFhWXCTM0MzTd7Ptzsax0m~qzNsqp3aXIwCPPOpYxixY9Xj58FnEHB0zs1-ed36OhGK-F89jt1k7VlvKnkRrOel20OBdQ4IQ__&Key-Pair-Id=APKAJLOHF5GGSLRBV4ZA','Плазмидная ДНК pBR322','60 мкг/мл','γ-излучение'),
	 ('Adeturon',1.45,500.0,5.0,'Средний','Производные тиомочевины','https://www.sciencedirect.com/science/article/abs/pii/S0027510798001663','Escherichia coli (штаммы GC2181, Hfr(λ), AB1157)','1500 мкг/мл','γ-излучение'),
	 ('UNII-S8Kc806H2T (Бис-диамид)',1.52,300.0,6.5,'Средний','Тиолы и предшественники','https://aacrjournals.org/cancerres/article/48/13/3641/492706/Radioprotection-of-Cells-in-Culture-by-WR-2721-and?guestAccessKey=','Клетки V79-171 (фибробласты легких хомячка)','1 мМ','γ-излучение'),
	 ('2-Ethyl-3-Hydroxy-6-Methylpyridine',1.28,1200.0,4.0,'Средний','Азот-кислородные гетероциклы','https://link.springer.com/article/10.1007/s11172-010-0042-2','Мыши','-','γ-излучение');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('WR 1065',1.75,150.0,0.5,'Очень высокий','Тиолы и предшественники','https://www.tandfonline.com/doi/abs/10.1080/09553000802460198','Мыши CD2F1','500 мг/кг','γ-излучение'),
	 ('Oxymetholone',1.14,5000.0,8.0,'Высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','640 мг/кг','γ-излучение'),
	 ('WR-151327',1.2,500.0,0.8,'Очень высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','200 мг/кг','γ-излучение'),
	 ('Glucan',1.4,500.0,2.0,'Низкий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','20 мг/кг','γ-излучение'),
	 ('Ginsan',1.45,500.0,2.0,'Низкий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','100 мг/кг','γ-излучение'),
	 ('Oxymetholone',1.14,5000.0,8.0,'Высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','640 мг/кг','γ-излучение'),
	 ('Orientin',1.37,150.0,4.0,'Высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','50 мкг/кг','γ-излучение'),
	 ('Vicenin',1.37,150.0,4.0,'Высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','50 мкг/кг','γ-излучение'),
	 ('Zingiber officinale (Ginger)',1.15,500.0,3.0,'Высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','10 мг/кг','γ-излучение'),
	 ('Abana',1.2,1800.0,6.0,'Средний','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','20 мг/кг','γ-излучение');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('Septilin',1.2,1250.0,6.0,'Средний','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','100 мг/кг','γ-излучение'),
	 ('Triphala',1.2,240.0,6.0,'Средний','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','10 мг/кг','γ-излучение'),
	 ('Mangifera indica',1.2,400.0,5.0,'Средний','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','2 мг/кг','γ-излучение'),
	 ('Ageratum conyzoides',1.3,3000.0,6.0,'Средний','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','75 мг/кг','γ-излучение'),
	 ('Aegle marmelos',1.15,1750.0,6.0,'Средний','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','15 мг/кг','γ-излучение'),
	 ('Panax ginseng',1.45,1200.0,12.0,'Средний','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','10 мг/кг','γ-излучение'),
	 ('Mentha arvensis',1.2,1000.0,3.0,'Высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','10 мг/кг','γ-излучение'),
	 ('α-TMG (Tocopherol monoglucoside)',1.09,1120.0,6.0,'Очень высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','600 мг/кг','γ-излучение'),
	 ('5-Androstenediol',1.26,4000.0,5.0,'Высокий','','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','160 мг/кг','γ-излучение'),
	 ('Phosphonol',1.65,1000.0,3.0,'Высокий','Фосфорорганические соединения','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','800 мг/к','γ-излучение');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('Tributyl Phosphate',1.05,3000.0,4.0,'Средний','Фосфорорганические соединения','https://link.springer.com/article/10.1007/s10967-022-08511-x','двухклеточные эмбрионы мышей','40 мкМ','рентгеновское (X-ray)'),
	 ('Deuterium Oxide',1.01,50000.0,100.0,'Очень низкий','Неорганические и координационные соединения','https://www.tandfonline.com/doi/abs/10.1080/09553009114550151','Клетки мышиной мастоцитомы P815-X2','-','рентгеновское (X-ray)'),
	 ('6-Methyluracil',1.1,5000.0,2.0,'Высокий','Азот-кислородные гетероциклы','https://link.springer.com/article/10.1007/BF00773821','Мыши BALB','225 мг/кг','γ-излучение'),
	 ('2-(2-Aminoethyl)isothiourea Dihydrobromide',1.68,120.0,1.5,'Очень высокий','Производные тиомочевины','https://www.tandfonline.com/doi/abs/10.1080/09553006314551441','Мыши CBA/Rij','200 мг/кг','рентгеновское (X-ray)'),
	 ('Tempol-H',1.38,1000.0,1.0,'Очень высокий','Азот-кислородные гетероциклы','https://www.sciencedirect.com/science/article/abs/pii/S0891584900001763','Мыши C3H','325 мг/кг','γ-излучение'),
	 ('Fenofibrate',1.12,1600.0,20.0,'Низкий','Производные фиброевой кислоты','https://pmc.ncbi.nlm.nih.gov/articles/PMC3429893/','Клетки HeLa (карцинома шейки матки человека)','10–30 мкМ','рентгеновское (X-ray)'),
	 ('Cystamine',1.83,150.0,2.5,'Высокий','Тиолы и предшественники','https://www.sciencedirect.com/science/article/abs/pii/S1214021X14600442','Мыши','175 мг/кг','γ-излучение'),
	 ('Zingerone',1.22,2500.0,3.0,'Высокий','Полифенолы','https://academic.oup.com/jrr/article/60/6/740/5607845?login=false&guestAccessKey=','Мыши C57BL/6J','100 мг/кг','рентгеновское (X-ray)'),
	 ('Aeol 10150',1.55,300.0,6.0,'Средний','Лазароиды (SOD-миметики)','https://radiation-research.kglmeridian.com/view/journals/rare/184/4/article-p422.xml','Мыши CBA/J','25 мг/кг','рентгеновское (X-ray)'),
	 ('Artemisinin',1.25,4228.0,2.0,'Высокий','Антибиотики / Противогрибковые','https://www.researchgate.net/profile/Md-Sadikuj-Jaman/publication/399411763_Natural_Radioprotectors_For_Oncology_Therapeutic_and_Diagnostic_Prospects/links/6959540e7e61d05b53165e07/Natural-Radioprotectors-For-Oncology-Therapeutic-and-Diagnostic-Prospects.pdf','Клетки глиомы человека','200 мкМ','γ-излучение');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('Ferulic Acid',1.3,2445.0,1.5,'Высокий','Полифенолы','https://link.springer.com/article/10.1186/s12967-017-1338-x','Лимфоциты человека','200 мкг/мл','γ-излучение'),
	 ('Glutathione',1.4,5000.0,1.8,'Очень высокий','Тиолы и предшественники','https://journals.lww.com/ijdr/_layouts/15/oaks.journals/downloadpdf.aspx?an=01363779-201425010-00019','-','-','-'),
	 ('Glycyrrhizic Acid',1.25,5000.0,12.0,'Низкий','Тритерпеноиды','','','',''),
	 ('Hesperidin',1.28,5000.0,4.0,'Средний','Полифенолы / Флавоноиды','https://journals.lww.com/jpbs/_layouts/15/oaks.journals/downloadpdf.aspx?an=01438291-202214020-00001','Мыши','- ','γ-излучение'),
	 ('Acetylcysteine',1.45,5000.0,2.2,'Высокий','Тиолы и предшественники','https://link.springer.com/article/10.1186/s12967-017-1338-x','Лимфоциты человека','-','Рентгеновское'),
	 ('Lycopene',1.18,5000.0,24.0,'Низкий','Каротиноиды и терпены','https://journals.lww.com/jpbs/_layouts/15/oaks.journals/downloadpdf.aspx?an=01438291-202214020-00001','Крысы','- ','γ-излучение'),
	 ('Rosmarinic Acid',1.32,5000.0,3.0,'Высокий','Полифенолы','https://link.springer.com/article/10.1186/s12967-017-1338-x','Лимфоциты человека','-','Рентгеновское'),
	 ('Simvastatin',1.25,4400.0,3.0,'Высокий','Статины','','','',''),
	 ('Genistein',1.32,5000.0,8.0,'Средний','Полифенолы / Флавоноиды','https://www.sciencedirect.com/science/article/abs/pii/S1359644607003054','Мыши','200 мг/кг','γ-излучение'),
	 ('Resveratrol',1.35,5000.0,3.0,'Высокий','Полифенолы / Стильбены','https://pmc.ncbi.nlm.nih.gov/articles/PMC2692544/?report=classic','Мыши, самцы, линия CBA/CaJ','100 мг/кг','γ-излучение');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('(-)-Epigallocatechin Gallate',1.42,3000.0,3.5,'Высокий','Полифенолы / Флавоноиды','https://link.springer.com/article/10.1186/s12967-017-1338-x','Клетки CD34+ человека','10 мкМ','Рентгеновское'),
	 ('Melatonin',1.38,1250.0,0.5,'Очень высокий','Азот-кислородные гетероциклы','https://journals.lww.com/ijdr/_layouts/15/oaks.journals/downloadpdf.aspx?an=01363779-201425010-00019','Клиническое исследование (фаза II, RTOG): пациенты с метастазами в мозг','-','Рентгеновское'),
	 ('Acteoside',1.45,5000.0,4.0,'Средний','Полифенолы / Фенолгликозиды','https://link.springer.com/article/10.1186/s12967-017-1338-x','Фибробласты кожи человека','-','Рентгеновское'),
	 ('Atorvastatin',1.22,750.0,14.0,'Низкий','Статины','https://link.springer.com/article/10.1186/s12967-017-1338-x','Мыши','20 мг/кг','Рентгеновское'),
	 ('Carvacrol',1.25,1800.0,1.5,'Высокий','Монотерпеноиды','https://link.springer.com/article/10.1186/s12967-017-1338-x','Лимфоциты человека','-','Рентгеновское'),
	 ('Isofraxidin',1.35,5000.0,3.5,'Высокий','Полифенолы / Кумарины','https://link.springer.com/article/10.1186/s12967-017-1338-x','Клетки лимфомы U937','100 мкМ','γ-излучение'),
	 ('Palifermin',1.25,1000.0,4.5,'Средний','Белки / Цитокины','https://link.springer.com/article/10.1186/s12967-017-1338-x','Человек','-','Рентгеновское'),
	 ('Vitamin E',1.28,5000.0,48.0,'Очень низкий','Антиоксиданты / Витамины','https://www.sciencedirect.com/science/article/abs/pii/S1214021X14600442','Мыши и клетки','200 мг/кг','γ-излучение'),
	 ('Vitamin C',1.32,11900.0,16.0,'Высокий','Антиоксиданты / Витамины','https://www.sciencedirect.com/science/article/abs/pii/S1214021X14600442','Мыши и клетки','150 мг/кг','γ-излучение'),
	 ('Vitamin A',1.22,2000.0,96.0,'Очень низкий','Антиоксиданты / Витамины','https://www.sciencedirect.com/science/article/abs/pii/S1214021X14600442','Мыши и клетки','200 мг/кг','γ-излучение');
INSERT INTO public.raw_radioprotectors (substance,fid,ld50,half_life,clearance,"class",citation,organism,protector_dose,radiation) VALUES
	 ('Lipoic acid',1.35,400.0,0.6,'Очень высокий','Тиолы и предшественники','https://journals.lww.com/ijdr/_layouts/15/oaks.journals/downloadpdf.aspx?an=01363779-201425010-00019','-','-','-'),
	 ('β-carotene',1.25,5000.0,24.0,'Низкий','Каротиноиды и терпены','https://journals.lww.com/ijdr/_layouts/15/oaks.journals/downloadpdf.aspx?an=01363779-201425010-00019','-','-','Рентгеновское');
