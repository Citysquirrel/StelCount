import { AdminModalContent } from "@/components/Modal";
import useColor from "@/lib/hooks/useColor";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { formatDateToYYYYMMDD } from "@/lib/functions/etc";
import VALIDATION from "@/lib/functions/validation";
import { useServerMutation } from "@/lib/hooks/useServerApi";
import { SongHistory } from "@/lib/types";
import {
	Box,
	Button,
	Checkbox,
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
	VStack,
} from "@chakra-ui/react";
import { Fragment } from "react";
import { Dispatch, SetStateAction, useMemo, useState } from "react";

interface BulkUpdateModalProps {
	isModalOpen: boolean;
	setIsModalOpen: Dispatch<SetStateAction<boolean>>;
	bulkIndex: number[];
	data: SongHistory[] | null;
	onSave?: () => void;
}

type Updates = Pick<SongHistory, "sungAt" | "youtubeVideoId" | "memo" | "isActive"> &
	Partial<Pick<SongHistory, "is3dRendered">> & {
		editState: boolean;
	};

export default function BulkUpdateModal({
	isModalOpen,
	setIsModalOpen,
	bulkIndex,
	data,
	onSave,
}: BulkUpdateModalProps) {
	const { mutedColor } = useColor();
	const toast = useToast();
	const defaultUpdates: Updates = {
		sungAt: "",
		youtubeVideoId: "",
		memo: "",
		editState: false,
		isActive: false,
		is3dRendered: undefined,
	};
	const [updates, setUpdates] = useState<Updates>(defaultUpdates);

	const editHistory = useServerMutation<void, { ids: number[]; updates: Updates }, "admin">({
		version: "admin",
		api: "/histories",
		method: "PATCH",
	});

	const hasUpdates = Boolean(
		updates.sungAt || updates.youtubeVideoId || updates.memo || updates.editState || updates.is3dRendered !== undefined,
	);
	const isVideoIdInvalid = updates.youtubeVideoId.length > 0 && !VALIDATION.youtubeId(updates.youtubeVideoId);

	const handleClose = () => {
		setUpdates(defaultUpdates);
		setIsModalOpen(false);
	};

	const handleInputValue = (key: keyof Updates, value?: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
		setUpdates((prev) => ({ ...prev, [key]: value || e.target.value }));
	};

	const handleCheckboxValue = (key: keyof Updates) => (e: React.ChangeEvent<HTMLInputElement>) => {
		setUpdates((prev) => ({ ...prev, [key]: e.target.checked }));
	};

	const handleSave = () => {
		if (!hasUpdates || isVideoIdInvalid || editHistory.isPending) return;
		editHistory.mutate(
			{ ids: bulkIndex, updates },
			{
				onSuccess: () => {
					handleClose();
					onSave && onSave();
				},
				onError: () => {
					toast({ description: "데이터 등록 중 서버 에러 발생" });
				},
			},
		);
	};

	const groupByKeys = <T extends object>(
		data: T[],
		whitelist: Extract<keyof T, string>[],
	): { [key: string]: any[] } => {
		return data.reduce(
			(acc, curr) => {
				for (const [key, value] of Object.entries(curr)) {
					if ((whitelist as string[]).includes(key)) {
						if (!acc[key]) {
							acc[key] = [];
						}
						acc[key].push(value);
					}
				}
				return acc;
			},
			{} as { [key: string]: any[] },
		);
	};

	const group = useMemo(() => groupByKeys(data || [], ["sungAt", "youtubeVideoId", "memo"]), [data]) as {
		sungAt: any[];
		youtubeVideoId: any[];
		memo: any[];
	};

	const renderHelperText = (set: Set<any>) => [...set].filter(Boolean).join(", ");

	return (
		<Modal isOpen={isModalOpen} onClose={handleClose}>
			<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
			<AdminModalContent>
				<ModalHeader>
					묶음 편집
					<Text fontSize="xs" color={mutedColor} fontWeight="400">
						{bulkIndex.join(", ")}
					</Text>
				</ModalHeader>

				<ModalCloseButton />
				<ModalBody>
					<Flex gap={3} flexDir={"column"}>
						<VStack flex={1}>
							<FormControl flex={1}>
								<FormLabel fontSize="sm">날짜</FormLabel>
								<Input size="sm" type="date" value={updates.sungAt || ""} onChange={handleInputValue("sungAt")} />
								<FormHelperText fontSize="xs">비워두면 기존 날짜를 유지합니다.</FormHelperText>
								<FormHelperText fontSize="xs" fontStyle={"italic"}>
									{[...new Set(group.sungAt?.map((s) => formatDateToYYYYMMDD(s)))].filter(Boolean).map((s, i, arr) => (
										<Fragment key={s}>
											<Box
												as="span"
												cursor="pointer"
												onClick={() => {
													setUpdates((prev) => ({ ...prev, sungAt: s }));
												}}
											>
												{s}
											</Box>
											{arr.length - 1 === i ? null : <Box as="span">, </Box>}
										</Fragment>
									))}
								</FormHelperText>
							</FormControl>
							<FormControl flex={1} isInvalid={isVideoIdInvalid}>
								<FormLabel fontSize="sm">유튜브 Video ID</FormLabel>
								<Input size="sm" value={updates.youtubeVideoId || ""} onChange={handleInputValue("youtubeVideoId")} />
								<FormHelperText fontSize="xs" fontStyle={"italic"}>
									{renderHelperText(new Set(group.youtubeVideoId))}
								</FormHelperText>
							</FormControl>
							<FormControl flex={1}>
								<FormLabel fontSize="sm">메모</FormLabel>
								<Input size="sm" value={updates.memo || ""} onChange={handleInputValue("memo")} />
								<FormHelperText fontSize="xs" fontStyle={"italic"}>
									{renderHelperText(new Set(group.memo))}
								</FormHelperText>
							</FormControl>
							<FormControl>
								<FormLabel fontSize="sm">3D 사용 여부</FormLabel>
								<Select
									size="sm"
									value={updates.is3dRendered === undefined ? "" : String(updates.is3dRendered)}
									onChange={(e) => {
										const value = e.target.value;
										setUpdates((prev) => ({ ...prev, is3dRendered: value === "" ? undefined : value === "true" }));
									}}
								>
									<option value="">기존 값 유지</option>
									<option value="true">3D 사용</option>
									<option value="false">3D 미사용</option>
								</Select>
							</FormControl>
							<VStack w="100%" alignItems={"flex-end"} gap={1}>
								<Checkbox isChecked={updates.editState} onChange={handleCheckboxValue("editState")}>
									활성화 여부 변경하기
								</Checkbox>
								<Checkbox
									isChecked={updates.isActive}
									onChange={handleCheckboxValue("isActive")}
									isDisabled={!updates.editState}
								>
									활성화
								</Checkbox>
							</VStack>
						</VStack>
					</Flex>
				</ModalBody>
				<ModalFooter>
					<Button variant="ghost" mr={3} onClick={handleClose}>
						취소
					</Button>
					<Button
						colorScheme="purple"
						onClick={handleSave}
						isDisabled={editHistory.isPending || !hasUpdates || isVideoIdInvalid}
					>
						적용하기
					</Button>
				</ModalFooter>
			</AdminModalContent>
		</Modal>
	);
}
