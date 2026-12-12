import { AdminModalContent } from "@/components/Modal";
import { normalizeKeyword } from "@/lib/functions/normalized";
import useColor from "@/lib/hooks/useColor";
import {
	Badge,
	Box,
	Button,
	Input,
	Modal,
	ModalBody,
	ModalCloseButton,
	ModalFooter,
	ModalHeader,
	ModalOverlay,
	Text,
} from "@chakra-ui/react";
import { KeyboardEvent, useMemo, useRef, useState } from "react";

export interface PickerSong {
	id: number;
	title: string;
	artist: string;
	isActive: boolean;
}

interface SongPickerProps {
	onClose: () => void;
	songs: PickerSong[];
	candidateIds: number[];
	initialQuery: string;
	context: string;
	onSelect: (songId: number | null) => void;
	hasSong: boolean;
}

const RESULT_LIMIT = 50;

/** 노래책 곡 고르기. 열릴 때마다 새로 마운트한다. */
export default function SongPicker({
	onClose,
	songs,
	candidateIds,
	initialQuery,
	context,
	onSelect,
	hasSong,
}: SongPickerProps) {
	const { mutedColor, fieldHoverBgColor, borderColor } = useColor();
	const inputRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const [query, setQuery] = useState(candidateIds.length ? "" : initialQuery);
	const [highlighted, setHighlighted] = useState(0);

	const results = useMemo(() => {
		const keyword = normalizeKeyword(query);
		if (!keyword) return candidateIds.flatMap((id) => songs.find((song) => song.id === id) ?? []);
		return songs
			.filter((song) => normalizeKeyword(`${song.title} ${song.artist}`).includes(keyword))
			.slice(0, RESULT_LIMIT);
	}, [query, songs, candidateIds]);

	const move = (index: number) => {
		setHighlighted(index);
		listRef.current?.children[index]?.scrollIntoView({ block: "nearest" });
	};
	const select = (id: number | null) => {
		onSelect(id);
		onClose();
	};
	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		// 일부 브라우저는 조합 확정 시 isComposing 대신 keyCode 229를 전달한다.
		if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
		if (event.key === "ArrowDown") move(Math.max(0, Math.min(highlighted + 1, results.length - 1)));
		else if (event.key === "ArrowUp") move(Math.max(highlighted - 1, 0));
		else if (event.key === "Enter" && results[highlighted]) select(results[highlighted].id);
		else return;
		event.preventDefault();
	};

	return (
		<Modal isOpen onClose={onClose} initialFocusRef={inputRef} scrollBehavior="inside">
			<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
			<AdminModalContent>
				<ModalHeader>
					노래책에서 곡 고르기
					<Text fontSize="xs" color={mutedColor} fontWeight="400" noOfLines={2}>
						{context}
					</Text>
				</ModalHeader>
				<ModalCloseButton />
				<ModalBody>
					<Input
						ref={inputRef}
						role="combobox"
						aria-label="곡명·가수 검색"
						aria-expanded
						aria-controls="song-picker-list"
						aria-activedescendant={results[highlighted] ? `song-option-${results[highlighted].id}` : undefined}
						placeholder="곡명이나 가수로 검색"
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							setHighlighted(0);
						}}
						onKeyDown={handleKeyDown}
					/>
					{!query && results.length > 0 && (
						<Text mt={4} fontSize="xs" color={mutedColor}>
							비슷한 곡
						</Text>
					)}
					<Box ref={listRef} id="song-picker-list" role="listbox" aria-label="곡 목록" mt={2} minH="120px">
						{results.map((song, index) => (
							<Box
								key={song.id}
								id={`song-option-${song.id}`}
								role="option"
								aria-selected={index === highlighted}
								px={3}
								py={2}
								cursor="pointer"
								bg={index === highlighted ? fieldHoverBgColor : undefined}
								borderBottom="1px solid"
								borderColor={borderColor}
								onMouseEnter={() => setHighlighted(index)}
								onClick={() => select(song.id)}
							>
								<Text fontSize="sm" fontWeight="semibold">
									{song.title} {!song.isActive && <Badge ml={1}>비활성</Badge>}
								</Text>
								<Text fontSize="xs" color={mutedColor}>
									{song.artist}
								</Text>
							</Box>
						))}
						{!results.length && (
							<Text fontSize="sm" color={mutedColor} py={6} textAlign="center">
								{query ? "노래책에서 찾지 못했습니다." : "곡명이나 가수로 검색해 주세요."}
							</Text>
						)}
					</Box>
				</ModalBody>
				<ModalFooter gap={2}>
					{hasSong && (
						<Button size="sm" variant="ghost" mr="auto" onClick={() => select(null)}>
							곡 연결 해제
						</Button>
					)}
					<Button size="sm" onClick={onClose}>
						닫기
					</Button>
				</ModalFooter>
			</AdminModalContent>
		</Modal>
	);
}
