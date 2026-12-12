import { AdminModalContent } from "@/components/Modal";
import { DefaultResponseData } from "@/lib/functions/fetch";
import useColor from "@/lib/hooks/useColor";
import { useServerMutation } from "@/lib/hooks/useServerApi";
import { SONGBOOK_REFRESH_NOTICE, TIMELINE_API } from "@/lib/timeline";
import {
	Button,
	Flex,
	FormControl,
	FormHelperText,
	FormLabel,
	Input,
	Modal,
	ModalBody,
	ModalCloseButton,
	ModalFooter,
	ModalHeader,
	ModalOverlay,
	Select,
	Text,
	useToast,
} from "@chakra-ui/react";
import { FormEvent, useState } from "react";
import { MdSearch, MdSwapVert } from "react-icons/md";
import SongFieldInput from "../Songbook/SongFieldInput";
import { PickerSong } from "./SongPicker";

export interface CreatedSong {
	id: number;
	title: string;
	artist: string;
	genre: string;
}

interface SongRegisterProps {
	title: string;
	artist: string;
	context: string;
	songs: PickerSong[];
	onClose: () => void;
	onCreated: (song: CreatedSong) => void;
}

const GENRES = ["K-POP", "J-POP", "POP"];
const CHEESES = ["잘몰라", "일반곡", "피토곡", "우엑곡", "숙제곡"];

export function SongRegister({ title, artist, context, songs, onClose, onCreated }: SongRegisterProps) {
	const { mutedColor } = useColor();
	const toast = useToast();
	const [song, setSong] = useState({ title, artist, genre: "", cheese: "잘몰라", notes: "" });
	const create = useServerMutation<DefaultResponseData<CreatedSong>, typeof song, "admin">({
		version: "admin",
		api: `${TIMELINE_API}/songs`,
		mutationOptions: {
			onSuccess: ({ data }) => {
				toast({ description: `노래책에 등록했습니다: ${data.title} / ${data.artist}`, status: "success" });
				onCreated(data);
				onClose();
			},
			onError: (error) => toast({ description: error.message, status: "error", duration: 6000 }),
		},
	});
	const openLyricSearch = () => {
		const query = [song.artist, song.title, "가사"].map((value) => value.trim()).filter(Boolean).join(" ");
		window.open(
			`https://www.google.com/search?q=${encodeURIComponent(query)}&udm=14`,
			"lyrics",
			"noopener,width=540,height=600",
		);
	};
	const canSubmit = Boolean(song.title.trim() && song.artist.trim() && song.genre);
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (canSubmit && !create.isPending) create.mutate(song);
	};

	return (
		<Modal isOpen onClose={onClose}>
			<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
			<AdminModalContent>
				<form onSubmit={submit}>
					<ModalHeader>
						노래책에 곡 등록
						<Text fontSize="xs" color={mutedColor} fontWeight="400" noOfLines={2}>
							{context}
						</Text>
					</ModalHeader>
					<ModalCloseButton />
					<ModalBody display="grid" gap={4}>
						<FormControl isRequired>
							<FormLabel fontSize="sm">곡명</FormLabel>
							<SongFieldInput
								field="title"
								songs={songs}
								maxLength={255}
								value={song.title}
								onChange={(value) => setSong({ ...song, title: value })}
							/>
						</FormControl>
						<Flex justify="center" gap={2}>
							<Button
								size="xs"
								variant="outline"
								leftIcon={<MdSwapVert />}
								onClick={() => setSong({ ...song, title: song.artist, artist: song.title })}
							>
								곡명과 가수 바꾸기
							</Button>
							<Button
								size="xs"
								variant="outline"
								leftIcon={<MdSearch />}
								isDisabled={!song.title.trim()}
								title="입력한 가수와 곡명으로 가사를 검색해 새 창에 엽니다."
								onClick={openLyricSearch}
							>
								가사 검색
							</Button>
						</Flex>
						<FormControl isRequired>
							<FormLabel fontSize="sm">가수</FormLabel>
							<SongFieldInput
								field="artist"
								songs={songs}
								maxLength={255}
								value={song.artist}
								onChange={(value) => setSong({ ...song, artist: value })}
							/>
						</FormControl>
						<Flex gap={4}>
							<FormControl isRequired>
								<FormLabel fontSize="sm">장르</FormLabel>
								<Select value={song.genre} onChange={(event) => setSong({ ...song, genre: event.target.value })}>
									<option value="">선택</option>
									{GENRES.map((genre) => (
										<option key={genre}>{genre}</option>
									))}
								</Select>
							</FormControl>
							<FormControl>
								<FormLabel fontSize="sm">치즈</FormLabel>
								<Select value={song.cheese} onChange={(event) => setSong({ ...song, cheese: event.target.value })}>
									{CHEESES.map((cheese) => (
										<option key={cheese}>{cheese}</option>
									))}
								</Select>
							</FormControl>
						</Flex>
						<FormControl>
							<FormLabel fontSize="sm">노래책 비고</FormLabel>
							<Input
								maxLength={255}
								value={song.notes}
								onChange={(event) => setSong({ ...song, notes: event.target.value })}
							/>
						</FormControl>
						<Text fontSize="xs" color={mutedColor}>
							등록하면 공개 노래책에 바로 보입니다. 나중에 시트에도 같은 곡을 넣으면 노래책에 두 개로 보일 수 있습니다.
						</Text>
						<Text fontSize="xs" color="#edbc83">
							{SONGBOOK_REFRESH_NOTICE}
						</Text>
					</ModalBody>
					<ModalFooter gap={2}>
						<Button size="sm" variant="ghost" onClick={onClose}>
							취소
						</Button>
						<Button size="sm" type="submit" colorScheme="purple" isDisabled={!canSubmit} isLoading={create.isPending}>
							등록하고 연결
						</Button>
					</ModalFooter>
				</form>
			</AdminModalContent>
		</Modal>
	);
}

interface SynonymDialogProps {
	song: PickerSong;
	candidates: string[];
	onClose: () => void;
	onAdded: (songId: number, synonyms: string[]) => void;
}

export function SynonymDialog({ song, candidates, onClose, onAdded }: SynonymDialogProps) {
	const { mutedColor } = useColor();
	const toast = useToast();
	const [value, setValue] = useState(candidates.length === 1 ? candidates[0] : "");
	const add = useServerMutation<
		DefaultResponseData<{ id: number; synonyms: string[]; added: boolean }>,
		{ synonym: string },
		"admin"
	>({
		version: "admin",
		api: `${TIMELINE_API}/songs/${song.id}/synonyms`,
		mutationOptions: {
			onSuccess: ({ msg, data }) => {
				toast({ description: msg, status: data.added ? "success" : "info" });
				onAdded(data.id, data.synonyms);
				onClose();
			},
			onError: (error) => toast({ description: error.message, status: "error", duration: 6000 }),
		},
	});
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (value.trim() && !add.isPending) add.mutate({ synonym: value });
	};

	return (
		<Modal isOpen onClose={onClose}>
			<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
			<AdminModalContent>
				<form onSubmit={submit}>
					<ModalHeader>별칭 추가</ModalHeader>
					<ModalCloseButton />
					<ModalBody>
						<FormControl>
							<FormLabel fontSize="sm">
								{song.title} / {song.artist}
							</FormLabel>
							{candidates.length > 1 && (
								<Flex gap={2} mb={2} wrap="wrap" align="center">
									<Text fontSize="xs" color={mutedColor}>
										댓글에서 곡명 고르기
									</Text>
									{candidates.map((candidate) => (
										<Button key={candidate} size="xs" variant="outline" onClick={() => setValue(candidate)}>
											{candidate}
										</Button>
									))}
								</Flex>
							)}
							<Input
								maxLength={100}
								placeholder="가수 이름이 아닌 곡의 다른 이름"
								value={value}
								onChange={(event) => setValue(event.target.value)}
							/>
							<FormHelperText>이후에 만드는 초안부터 이 이름도 같은 곡으로 찾습니다.</FormHelperText>
						</FormControl>
						<Text fontSize="xs" color="#edbc83" mt={3}>
							{SONGBOOK_REFRESH_NOTICE}
						</Text>
					</ModalBody>
					<ModalFooter gap={2}>
						<Button size="sm" variant="ghost" onClick={onClose}>
							취소
						</Button>
						<Button size="sm" type="submit" colorScheme="purple" isDisabled={!value.trim()} isLoading={add.isPending}>
							추가
						</Button>
					</ModalFooter>
				</form>
			</AdminModalContent>
		</Modal>
	);
}
