import Fuse from "fuse.js";
import Inko from "inko";

const inko = new Inko();

// 겹받침 딕셔너리
const doubleConsonantMap: Record<string, string> = {
	ㄳ: "ㄱㅅ",
	ㄵ: "ㄴㅈ",
	ㄶ: "ㄴㅎ",
	ㄺ: "ㄹㄱ",
	ㄻ: "ㄹㅁ",
	ㄼ: "ㄹㅂ",
	ㄽ: "ㄹㅅ",
	ㄾ: "ㄹㅌ",
	ㄿ: "ㄹㅍ",
	ㅀ: "ㄹㅎ",
	ㅄ: "ㅂㅅ",
};

export const normalizeKeyword = (str: string) => {
	let processed = str.normalize("NFC").toLowerCase();
	processed = processed.replace(/[ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ]/g, (match) => doubleConsonantMap[match]);
	return processed.replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-z0-9+\-&]/gi, "");
};

export const getChosung = (str: string) => {
	if (!str) return "";
	const cho = [
		"ㄱ",
		"ㄲ",
		"ㄴ",
		"ㄷ",
		"ㄸ",
		"ㄹ",
		"ㅁ",
		"ㅂ",
		"ㅃ",
		"ㅅ",
		"ㅆ",
		"ㅇ",
		"ㅈ",
		"ㅉ",
		"ㅊ",
		"ㅋ",
		"ㅌ",
		"ㅍ",
		"ㅎ",
	];
	let result = "";

	for (let i = 0; i < str.length; i++) {
		const code = str.charCodeAt(i) - 44032;
		if (code > -1 && code < 11172) result += cho[Math.floor(code / 588)];
		else result += str.charAt(i);
	}
	return result;
};

// 곡명에는 일본어 등이 섞이므로 normalizeKeyword와 달리 모든 문자를 남긴다.
const normalizeSongKeyword = (str: string) => {
	let processed = str
		.replace(/[\uFF01-\uFF9F]+/g, (value) => value.normalize("NFKC"))
		.normalize("NFC")
		.toLowerCase();
	processed = processed.replace(/[ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ]/g, (match) => doubleConsonantMap[match]);
	return processed.replace(/[^\p{L}\p{M}\p{N}+\-&]/gu, "");
};

/** 곡명·가수를 원문·초성·영타 기준으로 유사도 검색한다. 곡명이 맞은 곡을 가수만 맞은 곡보다 앞에 둔다. */
export function createSongSearch<T>(songs: T[], getText: (song: T) => { title: string; artist: string }) {
	const fuse = new Fuse(
		songs.map((song) => {
			const { title, artist } = getText(song);
			const searchTitle = normalizeSongKeyword(title);
			const searchArtist = normalizeSongKeyword(artist);
			return {
				song,
				searchTitle,
				searchTitleCho: getChosung(searchTitle),
				searchTitleEng: inko.ko2en(searchTitle),
				searchArtist,
				searchArtistCho: getChosung(searchArtist),
				searchArtistEng: inko.ko2en(searchArtist),
				// "지름길 이진아"처럼 곡명과 가수를 이어 친 검색어용
				searchFull: searchTitle + searchArtist,
			};
		}),
		{
			keys: [
				{ name: "searchTitle", weight: 2 },
				{ name: "searchTitleCho", weight: 2 },
				{ name: "searchTitleEng", weight: 2 },
				"searchArtist",
				"searchArtistCho",
				"searchArtistEng",
				"searchFull",
			],
			threshold: 0.4,
			ignoreLocation: true,
		},
	);

	// 빈 검색어는 전체를, 기호뿐인 검색어는 빈 결과를 돌려준다.
	return (query: string) => {
		const keyword = normalizeSongKeyword(query);
		if (!keyword) return query.trim() ? [] : songs;
		return fuse.search(keyword).map(({ item }) => item.song);
	};
}
