import type { RawMessage } from '../../src/main/modules/course-structure/types'

export const CAP_F001 =
  '#F001 1.1 - Apresentação   - By @autor_exemplo 💝\n\n01 - Introdução à Programação - Comece por aqui'
export const CAP_F058 =
  '#F058 4.1 - Gerando texto com Python\n\nCursos Adicionais\n=02 - Como usar bibliotecas e ferramentas\n==01 - Bibliotecas alternativas - das mais simples às mais usadas\n===4 - Utilizando as bibliotecas pagas'
export const CAP_BONUS_F002 =
  '#F002 Aula 01 - By @autor_exemplo 💝\n\n01 Bônus Iniciantes\n=01 Subindo de nível'
export const GUIDE_EXEMPLO = `🏆 GUIA DE NAVEGAÇÃO\n\n🏅 Seja bem-vindo(a). Use os links abaixo para navegar entre os módulos e aulas:\n\nDocuments\n#Doc001\n\n= 01 - Introdução à Programação - Comece por aqui\n#F001 #F002 #F003 #F004\n\n= 02 - Criando Programas com Python\n== 01 O que é Python\n#F005 #F006 #F007 #F008\n\n== 02 Criando Programas com Python\n#F009 #F010 #F011\n\n= Cursos Adicionais\n== 02 - Como usar bibliotecas e ferramentas\n=== 01 - Bibliotecas alternativas - das mais simples às mais usadas\n#F040 #F041 #F042`
export const GUIDE_PARTE_A = `= 05 Docker\n== 08 Docker Scout\n#F217 #F218\n\n= 06 POO - Orientação a objetos\n== 01 Fundamentos de orientação a objetos\n#F258 #F259`
export const GUIDE_PARTE_B = `== 02 Avançando com O.O\n#F270 #F271\n\n= 07 SOLID na prática - Princípios e aplicações em design de software\n== 02 Fundamentos\n#F297`

export const video = (id: number, text: string): RawMessage => ({
  id,
  date: id,
  text,
  media: {
    kind: 'video',
    fileName: null,
    mimeType: 'video/mp4',
    sizeBytes: 1000,
    durationSec: 60
  }
})
export const textMsg = (id: number, text: string): RawMessage => ({
  id,
  date: id,
  text,
  media: null
})
