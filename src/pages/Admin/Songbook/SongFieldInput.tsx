import { normalizeKeyword } from "@/lib/functions/normalized";
import useColor from "@/lib/hooks/useColor";
import { Box, Input, InputProps, Text } from "@chakra-ui/react";
import { KeyboardEvent, useId, useMemo, useState } from "react";

interface SongFieldInputProps extends Omit<InputProps, "value" | "onChange"> {
	field: "title" | "artist";
	/** 노래책에 등록된 곡. 편집 중인 곡은 빼고 넘긴다. */
	songs: readonly { title: string; artist: string }[];
	value: string;
	onChange: (value: string) => void;
}

const SUGGESTION_LIMIT = 8;

/** 노래책에 이미 있는 곡명·가수를 제안하는 입력칸. 목록에 없는 값도 그대로 쓸 수 있다. */
export default function SongFieldInput({ field, songs, value, onChange, ...props }: SongFieldInputProps) {
	const { bgCard, borderColor, fieldHoverBgColor, mutedColor } = useColor();
	const listId = useId();
	const [isOpen, setIsOpen] = useState(false);
	// 직접 고르기 전에는 -1이라 Enter가 입력한 값을 바꾸지 않는다.
	const [highlighted, setHighlighted] = useState(-1);

	const options = useMemo(() => {
		const grouped = new Map<string, string[]>();
		for (const song of songs) {
			const key = song[field].trim();
			if (!key) continue;
			const others = grouped.get(key) ?? [];
			others.push(field === "title" ? song.artist : song.title);
			grouped.set(key, others);
		}
		return [...grouped].map(([text, others]) => ({
			text,
			keyword: normalizeKeyword(text),
			hint: field === "title" ? others.join(", ") : `${others.length}곡`,
		}));
	}, [songs, field]);

	const suggestions = useMemo(() => {
		const keyword = normalizeKeyword(value);
		if (!isOpen || !keyword) return [];
		return options
			.filter((option) => option.keyword.includes(keyword))
			.sort(
				(a, b) =>
					Number(b.keyword.startsWith(keyword)) - Number(a.keyword.startsWith(keyword)) ||
					a.text.length - b.text.length ||
					a.text.localeCompare(b.text),
			)
			.slice(0, SUGGESTION_LIMIT);
	}, [options, value, isOpen]);

	const open = () => {
		setIsOpen(true);
		setHighlighted(-1);
	};
	const select = (text: string) => {
		onChange(text);
		setIsOpen(false);
	};
	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		// 일부 브라우저는 조합 확정 시 isComposing 대신 keyCode 229를 전달한다.
		if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
		if (event.key === "ArrowDown" && !isOpen) open();
		else if (!suggestions.length) return;
		else if (event.key === "ArrowDown") setHighlighted(Math.min(highlighted + 1, suggestions.length - 1));
		else if (event.key === "ArrowUp") setHighlighted(Math.max(highlighted - 1, -1));
		else if (event.key === "Enter" && suggestions[highlighted]) select(suggestions[highlighted].text);
		else if (event.key === "Escape") {
			// 목록만 닫고 모달은 열어 둔다.
			event.stopPropagation();
			setIsOpen(false);
		} else return;
		event.preventDefault();
	};

	return (
		<Box position="relative">
			<Input
				{...props}
				role="combobox"
				aria-autocomplete="list"
				aria-expanded={suggestions.length > 0}
				aria-controls={listId}
				aria-activedescendant={suggestions[highlighted] ? `${listId}-${highlighted}` : undefined}
				autoComplete="off"
				spellCheck={false}
				value={value}
				onChange={(event) => {
					onChange(event.target.value);
					open();
				}}
				onClick={open}
				onBlur={() => setIsOpen(false)}
				onKeyDown={handleKeyDown}
			/>
			{suggestions.length > 0 && (
				<Box
					id={listId}
					role="listbox"
					aria-label={field === "title" ? "등록된 곡명" : "등록된 가수"}
					position="absolute"
					top="100%"
					left={0}
					right={0}
					mt={1}
					maxH="240px"
					overflowY="auto"
					bg={bgCard}
					border="1px solid"
					borderColor={borderColor}
					borderRadius="md"
					boxShadow="md"
					zIndex={10}
					// 목록을 누를 때 입력칸이 포커스를 잃어 먼저 닫히지 않게 한다.
					onMouseDown={(event) => event.preventDefault()}
				>
					{suggestions.map((option, index) => (
						<Box
							key={option.text}
							id={`${listId}-${index}`}
							role="option"
							aria-selected={index === highlighted}
							ref={(element: HTMLDivElement | null) => {
								if (index === highlighted) element?.scrollIntoView({ block: "nearest" });
							}}
							px={3}
							py={2}
							cursor="pointer"
							bg={index === highlighted ? fieldHoverBgColor : undefined}
							_hover={{ bg: fieldHoverBgColor }}
							onClick={() => select(option.text)}
						>
							<Text fontSize="sm">{option.text}</Text>
							<Text fontSize="xs" color={mutedColor} noOfLines={1}>
								{option.hint}
							</Text>
						</Box>
					))}
				</Box>
			)}
		</Box>
	);
}
